import fs from 'node:fs';
import path from 'node:path';

const root = 'D:/iT/dsh-recall-readonly-round5-patch-20261203';
const indexPath = path.join(root, 'index.js');
const consolePath = path.join(root, 'console.html');

function normalize(text) { return text.replace(/\r\n/g, '\n'); }
function restore(text, eol) { return eol === '\r\n' ? text.replace(/\n/g, '\r\n') : text; }
function replaceOnce(text, oldText, newText, label) {
  const count = text.split(oldText).length - 1;
  if (count !== 1) throw new Error(`${label}: expected 1 occurrence, got ${count}`);
  return text.replace(oldText, newText);
}

let indexText = fs.readFileSync(indexPath, 'utf8');
const indexEol = indexText.includes('\r\n') ? '\r\n' : '\n';
indexText = normalize(indexText);
indexText = replaceOnce(
  indexText,
  `    // 只有明确号主换装或可靠日程服装，且 outfit 非空时才允许持久化。
    const persistableSource =
      value?.source==='owner-request'||value?.source==='schedule';
`,
  `    // 第四轮已确认 schedule 来源可能只是模型计划/补全，不能作为事实持久化；
    // 本轮仅保留号主明确换装的写盘资格，schedule 只作为只读上下文。
    const persistableSource = value?.source==='owner-request';
`,
  'disable schedule persistence'
);
fs.writeFileSync(indexPath, restore(indexText, indexEol), 'utf8');

let consoleText = fs.readFileSync(consolePath, 'utf8');
const consoleEol = consoleText.includes('\r\n') ? '\r\n' : '\n';
consoleText = normalize(consoleText);

consoleText = replaceOnce(
  consoleText,
  `var lifePersona='',calendarSelection='',hubSelection='',hubPreview=null,hubSearchResult='';`,
  `var lifePersona='',calendarSelection='',hubSelection='',hubPreview=null,hubSearchResult='',hubSnapshotState='idle';`,
  'add snapshot state'
);

consoleText = replaceOnce(
  consoleText,
  `      hubPreview=null;hubSearchResult='';if(hubSelection)try{hubPreview=(await api('POST','/im-bridge/features/memory-hub',{key:hubSelection,action:'snapshot'})).memoryHub;}catch{};`,
  `      hubPreview=null;hubSearchResult='';hubSnapshotState=hubSelection?'loading':'idle';if(hubSelection)try{var snap=await api('POST','/im-bridge/features/memory-hub',{key:hubSelection,action:'snapshot'});if(!snap?.memoryHub)throw Error('empty memory-hub snapshot');hubPreview=snap.memoryHub;hubSnapshotState='ready';}catch(e){hubPreview=null;hubSnapshotState='error';};`,
  'update load snapshot state'
);

consoleText = replaceOnce(
  consoleText,
  `    if(!keys.includes(hubSelection)){hubSelection=keys.includes(featureData?.memoryHub?.meta?.key)?featureData.memoryHub.meta.key:keys[0]||'';hubPreview=null;}
    var m=hubPreview||featureData?.memoryHub;`,
  `    if(!keys.includes(hubSelection)){hubSelection=keys.includes(featureData?.memoryHub?.meta?.key)?featureData.memoryHub.meta.key:keys[0]||'';hubPreview=null;hubSnapshotState='idle';}
    var m=hubSnapshotState==='ready'?hubPreview:(hubSnapshotState==='idle'?hubPreview||featureData?.memoryHub:null);`,
  'update memory markup selection'
);

const outMarker = `    var out='<div class="card"><h2>共享经历与个人记忆</h2>`;
const outLineMatch = consoleText.match(new RegExp(`(    var out='<div class="card"><h2>共享经历与个人记忆</h2>[^\\n]*\\n)`));
if (!outLineMatch) throw new Error('memory markup out line missing');
consoleText = consoleText.replace(
  outLineMatch[1],
  outLineMatch[1] +
  `    if(hubSnapshotState==='loading')return out+'<p class="muted">正在读取最新记忆快照…</p></div>';\n` +
  `    if(hubSnapshotState==='error')return out+'<p class="muted">最新记忆快照读取失败，请重试</p><div class="btnrow"><button id="hubSnapshotRetry">重试</button></div></div>';\n`
);

const oldAct = `    async function act(action,extra){
      var r=await api(
        'POST',
        '/im-bridge/features/memory-hub',
        Object.assign({action,key:hubSelection},extra||{})
      );
      if(action==='search'){
        // 搜索只更新搜索结果，不覆盖当前记忆快照。
        hubSearchResult=r.result?.text||'未找到相关来源';
        renderPane();
        return;
      }
      if(action==='snapshot'){
        hubPreview=r.memoryHub;
        renderPane();
        return;
      }
      if(['forget','clear','consolidate'].includes(action)){
        // 后端写操作成功后重新拉取 features 与显式 memory-hub snapshot。
        var loaded=await load();
        if(loaded===false||(hubSelection&&!hubPreview))
          throw new Error('最新记忆快照刷新失败，未更新界面');
        return;
      }
      hubPreview=r.memoryHub;
      renderPane();
    }
`;
const newAct = `    async function act(action,extra){
      if(action==='snapshot'){
        hubSnapshotState='loading';
        hubPreview=null;
        renderPane();
      }
      var r;
      try{
        r=await api(
          'POST',
          '/im-bridge/features/memory-hub',
          Object.assign({action,key:hubSelection},extra||{})
        );
      }catch(e){
        if(action==='snapshot'){
          hubSnapshotState='error';
          hubPreview=null;
          renderPane();
        }
        throw e;
      }
      if(action==='search'){
        // 搜索只更新搜索结果，不覆盖当前记忆快照。
        hubSearchResult=r.result?.text||'未找到相关来源';
        renderPane();
        return;
      }
      if(action==='snapshot'){
        if(!r?.memoryHub){
          hubSnapshotState='error';
          hubPreview=null;
          renderPane();
          throw new Error('最新记忆快照读取失败，请重试');
        }
        hubPreview=r.memoryHub;
        hubSnapshotState='ready';
        renderPane();
        return;
      }
      if(['forget','clear','consolidate'].includes(action)){
        // 写操作成功后先进入 loading，再重新读取 features 与显式 memory-hub snapshot。
        hubSnapshotState='loading';
        hubPreview=null;
        renderPane();
        var loaded=await load();
        if(loaded===false){
          hubSnapshotState='error';
          hubPreview=null;
          renderPane();
          throw new Error('最新记忆快照读取失败，请重试');
        }
        return;
      }
      hubPreview=r.memoryHub;
      renderPane();
    }
`;
consoleText = replaceOnce(consoleText, oldAct, newAct, 'replace console act with snapshot state');
consoleText = replaceOnce(
  consoleText,
  `    document.querySelectorAll('[data-hub-forget]').forEach(b=>{b.onclick=()=>act('forget',{id:b.dataset.hubForget}).catch(e=>toast(e.message));});`,
  `    document.querySelectorAll('[data-hub-forget]').forEach(b=>{b.onclick=()=>act('forget',{id:b.dataset.hubForget}).catch(e=>toast(e.message));});
    if($('hubSnapshotRetry'))$('hubSnapshotRetry').onclick=()=>act('snapshot').catch(e=>toast(e.message));`,
  'add snapshot retry handler'
);
fs.writeFileSync(consolePath, restore(consoleText, consoleEol), 'utf8');
console.log('ROUND5_PATCH_APPLIED');
