// Offline test harness for the round-1 message-body patch.
// Imports the REAL production functions from dsh-im-bridge/group-conversation.js
// and replays simulated assistant/message events only.
// No QQ send, no memory/accounting, no real tool, no network or external service.
// Virtual data only. Run: node offline-test.mjs
import { collectAssistantMessage, visibleAssistantText } from '../dsh-im-bridge/group-conversation.js';

// Mirror of index.js:600-607 textOfContent (read-only copy for the harness).
function textOfContent(content) {
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const block of content) {
    if (block && block.type === 'text' && typeof block.text === 'string') parts.push(block.text);
  }
  return parts.join('');
}

function newTurn() { return { parts: [], visibleParts: [] }; }

function replay(events) {
  const turn = newTurn();
  for (const ev of events) {
    const text = textOfContent(ev.message?.content);
    collectAssistantMessage(turn, ev.message, text);
  }
  return turn;
}

// case: { id, title, events, expectedFinal, expectedVisible?, expectedParts?, expectedPending? }
const cases = [
  // ---- 8 main cases (original report C1-C8) ----
  {
    id: 'C1', title: 'text + tool call in one message, then a final text',
    events: [
      { message: { content: [{ type: 'text', text: '我先查一下资料' }, { type: 'tool_call', id: 'c1', name: 'lookup' }] } },
      { message: { content: [{ type: 'text', text: '查到了，是这样' }] } },
    ],
    expectedFinal: '我先查一下资料\n\n查到了，是这样',
    expectedVisible: ['我先查一下资料', '查到了，是这样'],
  },
  {
    id: 'C2', title: 'text -> tool call -> tool result -> final text',
    events: [
      { message: { content: [{ type: 'text', text: '你好，我看看' }] } },
      { message: { content: [{ type: 'tool_call', id: 'c2a', name: 'lookup' }] } },
      { message: { content: [{ type: 'text', text: '查到了，是这样' }] } },
    ],
    expectedFinal: '你好，我看看\n\n查到了，是这样',
    expectedVisible: ['你好，我看看', '查到了，是这样'],
  },
  {
    id: 'C3', title: 'text -> multiple consecutive tool calls -> final text',
    events: [
      { message: { content: [{ type: 'text', text: '我来分步处理' }] } },
      { message: { content: [{ type: 'tool_call', id: 'c3a', name: 'read' }] } },
      { message: { content: [{ type: 'tool_call', id: 'c3b', name: 'write' }] } },
      { message: { content: [{ type: 'text', text: '处理完了，结果如下' }] } },
    ],
    expectedFinal: '我来分步处理\n\n处理完了，结果如下',
    expectedVisible: ['我来分步处理', '处理完了，结果如下'],
  },
  {
    id: 'C4', title: 'multiple call-carrying messages, no final plain text',
    events: [
      { message: { content: [{ type: 'text', text: '先读第一条' }, { type: 'tool_call', id: 'c4a', name: 'read' }] } },
      { message: { content: [{ type: 'text', text: '再读第二条' }, { type: 'tool_call', id: 'c4b', name: 'read' }] } },
    ],
    expectedFinal: '',
    expectedVisible: [],
  },
  {
    id: 'C5', title: 'tool call only, no text at all',
    events: [ { message: { content: [{ type: 'tool_call', id: 'c5', name: 'lookup' }] } } ],
    expectedFinal: '',
    expectedVisible: [],
  },
  {
    id: 'C6', title: 'plain text reply without any tool call',
    events: [ { message: { content: [{ type: 'text', text: '普通回复，没有工具调用' }] } } ],
    expectedFinal: '普通回复，没有工具调用',
    expectedVisible: ['普通回复，没有工具调用'],
  },
  {
    id: 'C7', title: 'after tool calls, no final text (process note must not be sent)',
    events: [
      { message: { content: [{ type: 'text', text: '我去调用一下工具' }, { type: 'tool_call', id: 'c7a', name: 'lookup' }] } },
      { message: { content: [{ type: 'tool_call', id: 'c7b', name: 'save' }] } } ],
    expectedFinal: '',
    expectedVisible: [],
  },
  {
    id: 'C8', title: 'multiple final plain texts accumulate, no duplication',
    events: [
      { message: { content: [{ type: 'text', text: '第一段话' }] } },
      { message: { content: [{ type: 'text', text: '第二段话' }] } } ],
    expectedFinal: '第一段话\n\n第二段话',
    expectedVisible: ['第一段话', '第二段话'],
  },

  // ---- 6 boundary cases ----
  {
    id: 'B1', title: 'content is not an array',
    events: [ { message: { content: { type: 'text', text: '不是数组' } } } ],
    expectedFinal: '',
    expectedVisible: [],
  },
  {
    id: 'B2', title: 'only reasoning/thinking block, no visible text',
    events: [ { message: { content: [{ type: 'thinking', thinking: '内心独白，不应对外' }] } } ],
    expectedFinal: '',
    expectedVisible: [],
  },
  {
    id: 'B3', title: 'whitespace-only text does not enter visible parts',
    events: [ { message: { content: [{ type: 'text', text: '   \n\t ' }] } } ],
    expectedFinal: '',
    expectedVisible: [],
  },
  {
    id: 'B4', title: 'empty toolCalls array does not count as a call',
    events: [ { message: { toolCalls: [], content: [{ type: 'text', text: '空调用数组仍按普通文本处理' }] } } ],
    expectedFinal: '空调用数组仍按普通文本处理',
    expectedVisible: ['空调用数组仍按普通文本处理'],
  },
  {
    id: 'B5', title: 'prefixed last audit part is NOT fallback-read from parts',
    // Construct a turn where the prefixed note lives only in audit parts.
    events: [],
    seed: { parts: ['【当前情绪底色：平静】不应被回退发出'], visibleParts: [] },
    expectedFinal: '',
    expectedVisible: [],
  },
  {
    id: 'B6', title: 'identical repeated plain text is de-duplicated',
    events: [
      { message: { content: [{ type: 'text', text: '同一句话' }] } },
      { message: { content: [{ type: 'text', text: '同一句话' }] } } ],
    expectedFinal: '同一句话',
    expectedVisible: ['同一句话'],
  },

  // ---- 4 new cases ----
  {
    id: 'N1', title: 'text -> call -> final text -> call again -> no final text',
    events: [
      { message: { content: [{ type: 'text', text: '开头说明' }] } },
      { message: { content: [{ type: 'tool_call', id: 'n1a', name: 'read' }] } },
      { message: { content: [{ type: 'text', text: '第一阶段结果' }] } },
      { message: { content: [{ type: 'tool_call', id: 'n1b', name: 'save' }] } } ],
    expectedFinal: '',
    expectedVisible: [],
  },
  {
    id: 'N2', title: 'text+call together, then two consecutive final texts',
    events: [
      { message: { content: [{ type: 'text', text: '我先准备一下' }, { type: 'tool_call', id: 'n2a', name: 'lookup' }] } },
      { message: { content: [{ type: 'text', text: '第一条结果' }] } },
      { message: { content: [{ type: 'text', text: '第二条结果' }] } } ],
    expectedFinal: '我先准备一下\n\n第一条结果\n\n第二条结果',
    expectedVisible: ['我先准备一下', '第一条结果', '第二条结果'],
  },
  {
    id: 'N3', title: 'several distinct fragments plus a repeated fragment',
    events: [
      { message: { content: [{ type: 'text', text: '甲' }] } },
      { message: { content: [{ type: 'text', text: '乙' }] } },
      { message: { content: [{ type: 'text', text: '甲' }] } },
      { message: { content: [{ type: 'text', text: '丙' }] } } ],
    expectedFinal: '甲\n\n乙\n\n丙',
    expectedVisible: ['甲', '乙', '丙'],
  },
  {
    id: 'N4', title: 'reasoning/thinking + tool call only must not reach visibleParts',
    events: [ { message: { content: [
      { type: 'thinking', thinking: '推理过程' },
      { type: 'tool_call', id: 'n4', name: 'lookup' } ] } } ],
    expectedFinal: '',
    expectedVisible: [],
    expectedPending: [],
  },
];

let pass = 0;
let fail = 0;
const failures = [];

for (const c of cases) {
  let turn;
  if (c.seed) {
    turn = { parts: [...c.seed.parts], visibleParts: [...c.seed.visibleParts] };
    for (const ev of c.events) {
      const text = textOfContent(ev.message?.content);
      collectAssistantMessage(turn, ev.message, text);
    }
  } else {
    turn = replay(c.events);
  }
  const actualFinal = visibleAssistantText(turn);
  const actualVisible = [...(turn.visibleParts || [])];
  const checks = [];
  checks.push({ name: 'final', expected: JSON.stringify(c.expectedFinal), actual: JSON.stringify(actualFinal), ok: actualFinal === c.expectedFinal });
  if (c.expectedVisible) {
    checks.push({ name: 'visibleParts', expected: JSON.stringify(c.expectedVisible), actual: JSON.stringify(actualVisible), ok: JSON.stringify(actualVisible) === JSON.stringify(c.expectedVisible) });
  }
  if (c.expectedPending) {
    const actualPending = [...(turn.pendingToolParts || [])];
    checks.push({ name: 'pendingToolParts', expected: JSON.stringify(c.expectedPending), actual: JSON.stringify(actualPending), ok: JSON.stringify(actualPending) === JSON.stringify(c.expectedPending) });
  }
  const caseOk = checks.every(x => x.ok);
  if (caseOk) { pass++; } else { fail++; failures.push(c.id); }
  console.log('===== ' + c.id + ' | ' + c.title + ' -> ' + (caseOk ? 'PASS' : 'FAIL'));
  for (const ch of checks) {
    console.log('  [' + ch.name + '] ' + (ch.ok ? 'OK' : 'MISMATCH') + ' expected=' + ch.expected + ' actual=' + ch.actual);
  }
  console.log('  parts=' + JSON.stringify(turn.parts));
  console.log('  visibleParts=' + JSON.stringify(actualVisible));
  console.log('');
}

console.log('===== SUMMARY =====');
console.log('total=' + cases.length + ' pass=' + pass + ' fail=' + fail);
if (fail > 0) { console.log('FAILED_CASES=' + failures.join(',')); process.exit(1); }
console.log('ALL_TESTS_PASS');
