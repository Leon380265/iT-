/**
 * M3 candidate: test-session-only audit.
 *
 * Records metadata and hashes only. It never writes system-prompt text, memory text, QQ numbers,
 * chat ids, credentials, or tool result content into the audit file.
 *
 * The audit listens to the same scoped `session/event` stream that already persists the test
 * session, and hashes:
 * - the actual system/message text,
 * - the actual request/header tool table,
 * - the sorted tool-name list,
 * - every tool/call and tool/result.
 */

import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname } from 'node:path'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Context } from 'cordis'
import {
  R1_TEST_ALLOWED_TOOL,
  R1_TEST_AUTHORIZATION_MARKER,
  R1_TEST_MAX_CALLS,
  assertR1TestEnvironment,
  type R1AuditSink,
  type R1TestAuthorizationState,
} from './r1-test-constants'

const MARKER = R1_TEST_AUTHORIZATION_MARKER
const MAX_CALLS = R1_TEST_MAX_CALLS

type SessionEventLike = {
  type: string
  seq: number
  time: number
  data: Record<string, unknown>
}

type ContentLike = string | readonly { type?: string; text?: string }[] | undefined

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

function textOfContent(content: ContentLike): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter(block => block && block.type === 'text' && typeof block.text === 'string')
    .map(block => block.text as string)
    .join('')
}

function safeParse(value: unknown): unknown {
  if (typeof value !== 'string') return undefined
  try { return JSON.parse(value) } catch { return undefined }
}

function toolNamesFromHeader(tools: unknown): string[] {
  if (!Array.isArray(tools)) return []
  return tools
    .map(tool => (tool && typeof tool === 'object' && typeof (tool as { name?: unknown }).name === 'string')
      ? (tool as { name: string }).name
      : '')
    .filter(name => name.length > 0)
    .sort()
}

function toolTableHash(tools: unknown): string {
  return sha256(JSON.stringify(Array.isArray(tools) ? tools : []))
}

function toolNamesHash(names: readonly string[]): string {
  return sha256(names.join('\n'))
}

export class R1TestAudit implements R1AuditSink {
  private readonly records: Record<string, unknown>[] = []
  private readonly auditPath: string
  private readonly agentCtx: Context
  private readonly agent: Agent
  private off: (() => void) | undefined
  private disposed = false

  private auth: R1TestAuthorizationState = {
    active: false,
    allowedTool: R1_TEST_ALLOWED_TOOL,
    maxCalls: MAX_CALLS,
    restrictionActive: false,
    guardActive: false,
  }

  private latestSystemPromptSha256 = ''
  private latestSystemPromptLength = 0
  private latestMarkerIndex = -1
  private systemPromptCount = 0

  private latestToolTableSha256 = ''
  private latestToolNamesSha256 = ''
  private latestToolCount = 0
  private toolTableCount = 0

  private readonly calls = new Map<string, { name: string; seq: number; time: number; attempt: number }>()
  private readonly attemptsByName = new Map<string, number>()
  private readonly organTools = new Set<string>()
  private bridgeStarted = false
  private bridgeReturned = false
  private bridgeReturnedOk = false
  private bridgeAttempts = 0
  private bridgeAuthorizations: boolean[] = []
  private deniedResults = 0
  private orphanResults = 0

  constructor(agentCtx: Context, agent: Agent, auditPath: string) {
    this.agentCtx = agentCtx
    this.agent = agent
    this.auditPath = auditPath
    mkdirSync(dirname(auditPath), { recursive: true })
    writeFileSync(auditPath, '', 'utf8')
  }

  start(): void {
    assertR1TestEnvironment()
    const ctx = this.agentCtx as unknown as { on?: (name: string, listener: (session: unknown, event: unknown) => void) => () => void }
    if (typeof ctx.on !== 'function') {
      throw new Error('R1 M3 refused to run: agentCtx.on(session/event) is unavailable')
    }
    this.off = ctx.on('session/event', (_session, event) => {
      this.handle(event as SessionEventLike)
    })
  }

  setAuthorization(state: R1TestAuthorizationState): void {
    this.auth = { ...state }
    this.record({
      type: 'authorization/state',
      active: state.active,
      allowedTool: state.allowedTool,
      maxCalls: state.maxCalls,
      restrictionActive: state.restrictionActive,
      guardActive: state.guardActive,
    })
  }

  record(event: Record<string, unknown>): void {
    if (this.disposed) return
    const stamped = { schemaVersion: 1, at: new Date().toISOString(), ...event }
    this.records.push(stamped)
    appendFileSync(this.auditPath, JSON.stringify(stamped) + '\n', 'utf8')
  }

  private handle(event: SessionEventLike): void {
    switch (event.type) {
      case 'system/message': {
        const message = event.data.message as { content?: ContentLike } | undefined
        const text = textOfContent(message?.content)
        const markerIndex = text.indexOf(MARKER)
        this.latestSystemPromptSha256 = sha256(text)
        this.latestSystemPromptLength = text.length
        this.latestMarkerIndex = markerIndex
        this.systemPromptCount += 1
        this.record({
          type: 'audit/system-prompt',
          seq: event.seq,
          time: event.time,
          turn: event.data.turn,
          step: event.data.step,
          sha256: this.latestSystemPromptSha256,
          length: this.latestSystemPromptLength,
          markerPresent: markerIndex >= 0,
          markerIndex,
          markerCount: text.split(MARKER).length - 1,
        })
        return
      }

      case 'request/header': {
        const header = event.data.header as { tools?: unknown } | undefined
        const tools = header?.tools
        const names = toolNamesFromHeader(tools)
        this.latestToolTableSha256 = toolTableHash(tools)
        this.latestToolNamesSha256 = toolNamesHash(names)
        this.latestToolCount = names.length
        this.toolTableCount += 1
        this.record({
          type: 'audit/tool-table',
          seq: event.seq,
          time: event.time,
          toolTableSha256: this.latestToolTableSha256,
          toolNamesSha256: this.latestToolNamesSha256,
          toolCount: this.latestToolCount,
          toolNames: names,
          authorizationActive: this.auth.active,
          restrictionActive: this.auth.restrictionActive,
          guardActive: this.auth.guardActive,
        })
        return
      }

      case 'tool/call': {
        const callId = String(event.data.callId ?? '')
        const name = String(event.data.name ?? '')
        const attempt = (this.attemptsByName.get(name) ?? 0) + 1
        this.attemptsByName.set(name, attempt)
        this.calls.set(callId, { name, seq: event.seq, time: event.time, attempt })

        const parsed = safeParse(event.data.arguments)
        const argumentKeys = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? Object.keys(parsed as Record<string, unknown>).sort()
          : []
        const bridge = name === R1_TEST_ALLOWED_TOOL
        if (bridge) {
          this.bridgeStarted = true
          this.bridgeAttempts = attempt
          this.bridgeAuthorizations.push(this.auth.active && this.auth.restrictionActive && this.auth.guardActive)
        }
        if (name.startsWith('organ_')) this.organTools.add(name)

        const bridgeArgs = bridge && parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? parsed as Record<string, unknown>
          : undefined
        this.record({
          type: 'audit/tool-call',
          seq: event.seq,
          time: event.time,
          callId,
          name,
          attempt,
          started: true,
          argumentKeys,
          argumentsSha256: sha256(typeof event.data.arguments === 'string' ? event.data.arguments : JSON.stringify(event.data.arguments ?? null)),
          bridgeAction: bridgeArgs?.action,
          bridgeTopics: Array.isArray(bridgeArgs?.topics) ? bridgeArgs.topics : undefined,
          bridgeQuerySha256: typeof bridgeArgs?.query === 'string' ? sha256(bridgeArgs.query) : undefined,
          authorizationActive: this.auth.active,
          restrictionActive: this.auth.restrictionActive,
          guardActive: this.auth.guardActive,
          memorySource: bridge ? 'bridge' : name.startsWith('organ_') ? 'organ' : 'none',
        })
        return
      }

      case 'tool/result': {
        const message = event.data.message as { toolCallId?: unknown; isError?: unknown; content?: ContentLike } | undefined
        const callId = String(message?.toolCallId ?? '')
        const start = this.calls.get(callId)
        const name = start?.name ?? '<unknown>'
        const orphan = start === undefined
        if (orphan) this.orphanResults += 1
        const error = event.data.error as { code?: unknown; name?: unknown } | undefined
        const errorCode = String(error?.code ?? (message?.isError === true ? 'UNKNOWN' : ''))
        const isError = message?.isError === true
        const resultText = textOfContent(message?.content)

        if (name === R1_TEST_ALLOWED_TOOL) {
          this.bridgeReturned = true
          this.bridgeReturnedOk = !isError
        }
        if (isError && errorCode.length > 0) this.deniedResults += 1

        this.record({
          type: 'audit/tool-result',
          seq: event.seq,
          time: event.time,
          callId,
          name,
          returned: true,
          startedSeq: start?.seq,
          startedTime: start?.time,
          durationMs: start ? event.time - start.time : undefined,
          isError,
          orphan,
          errorCode,
          resultLength: resultText.length,
          memorySource: name === R1_TEST_ALLOWED_TOOL ? 'bridge' : name.startsWith('organ_') ? 'organ' : 'none',
        })
        return
      }
    }
  }

  summary(): Record<string, unknown> {
    const organToolNames = [...this.organTools].sort()
    const authorizationEffective = this.bridgeStarted
      && this.bridgeAuthorizations.length > 0
      && this.bridgeAuthorizations.every(Boolean)
    return {
      type: 'audit/summary',
      systemPromptSha256: this.latestSystemPromptSha256,
      systemPromptLength: this.latestSystemPromptLength,
      systemPromptCount: this.systemPromptCount,
      authorizationMarkerIndex: this.latestMarkerIndex,
      toolTableSha256: this.latestToolTableSha256,
      toolNamesSha256: this.latestToolNamesSha256,
      toolCount: this.latestToolCount,
      toolTableCount: this.toolTableCount,
      bridgeStarted: this.bridgeStarted,
      bridgeReturned: this.bridgeReturned,
      bridgeReturnedOk: this.bridgeReturnedOk,
      bridgeAttempts: this.bridgeAttempts,
      bridgeCallLimit: MAX_CALLS,
      callLimitExceeded: this.bridgeAttempts > MAX_CALLS,
      organToolsCalled: organToolNames,
      organToolCallCount: organToolNames.length,
      deniedResults: this.deniedResults,
      orphanResults: this.orphanResults,
      authorizationEffective,
      authorization: { ...this.auth },
    }
  }

  finish(): Record<string, unknown>[] {
    if (!this.disposed) this.record(this.summary())
    return [...this.records]
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.off?.()
    this.off = undefined
  }
}
