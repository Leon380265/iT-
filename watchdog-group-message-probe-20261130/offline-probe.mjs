// Offline read-only probe (delivery archive): replays simulated assistant/message
// sequences through the real collectAssistantMessage / visibleAssistantText from
// group-conversation.js. No QQ send, no memory/accounting, no external tool call.
// Virtual data only. Run: node offline-probe.mjs  (from this delivery directory)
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

function newTurn() { return { parts: [], visibleParts: [], startedAt: Date.now() }; }

function replay(events) {
  const turn = newTurn();
  const trace = [];
  for (const ev of events) {
    const text = textOfContent(ev.message?.content);
    collectAssistantMessage(turn, ev.message, text);
    trace.push({
      text: text || '(empty)',
      parts: [...turn.parts],
      visibleParts: [...turn.visibleParts],
      hadToolCalls: !!turn.hadToolCalls,
    });
  }
  return { turn, trace, final: visibleAssistantText(turn) };
}

const cases = [
  { id: 'C1', title: 'single assistant/message with text + tool call together',
    events: [ { message: { content: [
      { type: 'text', text: '我先查一下资料' },
      { type: 'tool_call', id: 'c1', name: 'lookup' } ] } } ] },
  { id: 'C2', title: 'text -> tool call -> tool result -> final text',
    events: [
      { message: { content: [{ type: 'text', text: '你好，我看看' }] } },
      { message: { content: [{ type: 'tool_call', id: 'c2a', name: 'lookup' }] } },
      { message: { content: [{ type: 'text', text: '查到了，是这样' }] } } ] },
  { id: 'C3', title: 'text -> multiple consecutive tool calls -> final text',
    events: [
      { message: { content: [{ type: 'text', text: '我来分步处理' }] } },
      { message: { content: [{ type: 'tool_call', id: 'c3a', name: 'read' }] } },
      { message: { content: [{ type: 'tool_call', id: 'c3b', name: 'write' }] } },
      { message: { content: [{ type: 'text', text: '处理完了，结果如下' }] } } ] },
  { id: 'C4', title: 'multiple assistant/messages each carrying a tool call',
    events: [
      { message: { content: [
        { type: 'text', text: '先读第一条' },
        { type: 'tool_call', id: 'c4a', name: 'read' } ] } },
      { message: { content: [
        { type: 'text', text: '再读第二条' },
        { type: 'tool_call', id: 'c4b', name: 'read' } ] } } ] },
  { id: 'C5', title: 'tool call only, no text at all',
    events: [ { message: { content: [{ type: 'tool_call', id: 'c5', name: 'lookup' }] } } ] },
  { id: 'C6', title: 'plain text reply without any tool call',
    events: [ { message: { content: [{ type: 'text', text: '普通回复，没有工具调用' }] } } ] },
  { id: 'C7', title: 'after tool calls, no final text',
    events: [
      { message: { content: [
        { type: 'text', text: '我去调用一下工具' },
        { type: 'tool_call', id: 'c7a', name: 'lookup' } ] } },
      { message: { content: [{ type: 'tool_call', id: 'c7b', name: 'save' }] } } ] },
  { id: 'C8', title: 'multiple final plain texts (overwrite / duplicate check)',
    events: [
      { message: { content: [{ type: 'text', text: '第一段话' }] } },
      { message: { content: [{ type: 'text', text: '第二段话' }] } } ] },
];

for (const c of cases) {
  const r = replay(c.events);
  console.log('===== ' + c.id + ' | ' + c.title);
  r.trace.forEach((t, i) => {
    console.log(`  step ${i + 1} text=${JSON.stringify(t.text)}`);
    console.log(`        parts=${JSON.stringify(t.parts)}`);
    console.log(`        visibleParts=${JSON.stringify(t.visibleParts)} hadToolCalls=${t.hadToolCalls}`);
  });
  console.log('  FINAL visibleAssistantText=' + JSON.stringify(r.final));
  console.log('');
}

const topLevel = [
  { label: 'message.toolCalls', message: { toolCalls: [{ id: 'x', name: 'lookup' }], content: [{ type: 'text', text: '顶层 toolCalls 正文' }] } },
  { label: 'message.tool_calls', message: { tool_calls: [{ id: 'y', name: 'lookup' }], content: [{ type: 'text', text: '顶层 tool_calls 正文' }] } },
];
for (const t of topLevel) {
  const turn = newTurn();
  const text = textOfContent(t.message.content);
  collectAssistantMessage(turn, t.message, text);
  console.log('TOP-LEVEL ' + t.label + ' -> parts=' + JSON.stringify(turn.parts) + ' visibleParts=' + JSON.stringify(turn.visibleParts) + ' final=' + JSON.stringify(visibleAssistantText(turn)));
}
