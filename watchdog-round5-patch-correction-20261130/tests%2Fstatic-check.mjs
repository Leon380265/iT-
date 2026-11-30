import { readFileSync, writeFileSync } from 'node:fs';

const INDEX = 'D:\\iT\\dsh-im-bridge\\index.js';
const CAP = 'D:\\iT\\dsh-im-bridge\\agent-capabilities.js';
// 检查脚本内存中归一化行尾，仅用于子串匹配，不回写文件。
const idx = readFileSync(INDEX, 'utf8').replace(/\r\n/g, '\n');
const cap = readFileSync(CAP, 'utf8').replace(/\r\n/g, '\n');

const results = [];
function check(name, actual, expected) {
  const pass = actual === expected;
  results.push({ name, actual, expected, pass });
  console.log((pass ? 'PASS' : 'FAIL') + ' | ' + name + ' | expected=' + expected + ' actual=' + actual);
}
function count(s, sub) {
  let n = 0, i = 0;
  while ((i = s.indexOf(sub, i)) !== -1) { n++; i += sub.length; }
  return n;
}

// ---------- D. 执行登记收尾（静态） ----------
check('D1 登记 set 仅一处', count(idx, 'activeToolExecutions.set(__activeToolId, {'), 1);
check('D2 移除登记 delete 共三处(release闭包/F成功/G非超时catch)', count(idx, 'activeToolExecutions.delete(__activeToolId)'), 3);
check('D3a 声明初始化一处', count(idx, 'let context, __activeToolId = null;'), 1);
check('D3b 登记 ID 清空三处(release闭包/F成功/G非超时catch)', count(idx, '  __activeToolId = null;'), 3);
check('D3c rawHost.then 挂载 release 成功/失败双回调', count(idx, 'rawHost.then(__releaseActiveTool, __releaseActiveTool);'), 1);
check('D4 无旧回调残留 (args)=>services.comfyui(args)', count(cap, '(args)=>services.comfyui(args)'), 0);

const setStart = idx.indexOf('activeToolExecutions.set(__activeToolId, {');
const setBlock = idx.slice(setStart, idx.indexOf('});', setStart) + 3);
check('D5 登记块不含 arguments', setBlock.includes('arguments'), false);
check('D6 登记块含 key 字段', setBlock.includes('key:'), true);
check('D7 登记块含 turn 字段', setBlock.includes('turn:'), true);
check('D8 登记块含 tool 字段', setBlock.includes('tool:'), true);
check('D9 登记块含 startedAt', setBlock.includes('startedAt:'), true);
check('D10 登记块含 signal', setBlock.includes('signal:'), true);

// 定位 tools/execute 目标 catch（finish 之后的那个 catch）
const finishAnchor = idx.indexOf('executionRuntime.finish(exec,context,result);recordInvocation');
const afterFinish = idx.slice(finishAnchor, finishAnchor + 600);
check('D11 catch 开头先移除登记', afterFinish.includes('}catch(error){') && afterFinish.indexOf('activeToolExecutions.delete(__activeToolId)') > afterFinish.indexOf('}catch(error){'), true);
check('D12 catch 移除登记在 TOOL_TIMEOUT 分支之前', afterFinish.indexOf('activeToolExecutions.delete(__activeToolId)') > afterFinish.indexOf('}catch(error){') && afterFinish.indexOf('activeToolExecutions.delete(__activeToolId)') < afterFinish.indexOf("error?.code==='TOOL_TIMEOUT'"), true);

// ---------- D. 登记隔离（离线模拟） ----------
const activeToolExecutions = new Map();
const idA = 'exec-a', idB = 'exec-b';
activeToolExecutions.set(idA, { key: 'k1', turn: 't1', tool: 'tool-a', startedAt: 1_700_000_000_000, signal: null });
activeToolExecutions.set(idB, { key: 'k2', turn: 't2', tool: 'tool-b', startedAt: 1_700_000_001_000, signal: null });
activeToolExecutions.delete(idA);
check('D13 删 idA 后 idA 不在登记', activeToolExecutions.has(idA), false);
check('D14 删 idA 不影响 idB', activeToolExecutions.has(idB), true);

// ---------- E. ComfyUI signal 传递（静态） ----------
check('E1 capabilities 回调收到 context/exec', count(cap, '(args,context,exec)=>services.comfyui(args,context,exec)'), 1);
check('E2 index 服务读取 exec.signal 或 context.signal', count(idx, 'const signal=exec?.signal||context?.signal;'), 1);
check('E3 interruptOnAbort:true 传三处(caption/chat/image)', count(idx, '{signal,interruptOnAbort:true}'), 3);
check('E4 release 透传 {signal}', count(idx, 'rt.release({signal})'), 1);
check('E5 status 原功能保留', count(idx, "if(args.action==='status')return rt.status();"), 1);
check('E6 queue 原功能保留', count(idx, "if(args.action==='queue')return {ok:true,...(await rt.queue())};"), 1);
check('E7 未在 index 读取/改写 targetedInterrupt 配置', count(idx, 'targetedInterrupt'), 0);
check('E8 caption 调用带 signal 选项', idx.includes('rt.caption(\n            {image:args.image,text:args.text},\n            {signal,interruptOnAbort:true}'), true);
check('E9 chat run 带 signal 选项', idx.includes("rt.run(\n            args.slow===true?'chat-slow':'chat',\n            {text:args.text,history:args.history||[]},\n            {signal,interruptOnAbort:true}"), true);
check('E10 image run 带 signal 选项', idx.includes("rt.run(\n            'image',\n            {prompt:args.prompt,negativePrompt:args.negativePrompt,seed:args.seed},\n            {signal,interruptOnAbort:true}"), true);

const failed = results.filter(r => !r.pass);
const summary = { total: results.length, passed: results.length - failed.length, failed: failed.length, results };
writeFileSync('D:\\iT\\watchdog-round5-patch-20261130\\tests\\static-check-results.json', JSON.stringify(summary, null, 2), 'utf8');
console.log('\nSUMMARY total=' + summary.total + ' passed=' + summary.passed + ' failed=' + summary.failed);
if (failed.length) process.exit(1);
