import fs from 'node:fs';
import path from 'node:path';

const root = 'D:/iT/dsh-recall-readonly-round4-patch-20261203';
const indexPath = path.join(root, 'index.js');
const consolePath = path.join(root, 'console.html');

function normalize(text) {
  return text.replace(/\r\n/g, '\n');
}
function restore(text, eol) {
  return eol === '\r\n' ? text.replace(/\n/g, '\r\n') : text;
}
function replaceOnce(text, oldText, newText, label) {
  const count = text.split(oldText).length - 1;
  if (count !== 1) throw new Error(`${label}: expected 1 occurrence, got ${count}`);
  return text.replace(oldText, newText);
}

let indexText = fs.readFileSync(indexPath, 'utf8');
const indexEol = indexText.includes('\r\n') ? '\r\n' : '\n';
indexText = normalize(indexText);

const oldHistory = `    const recent=messages.filter(r=>
      r.chat===chat.key&&
      (r.accountId||'')===(settings.activeAccountId||'')&&
      r.personaId===p.id&&
      calendarNow(r.time,'Asia/Shanghai').day===day
    ).map((r,i,rows)=>({
      ...r,
      request:r.dir==='out'
        ? [...rows.slice(0,i)].reverse()
            .find(v=>v.chat===r.chat&&v.dir==='in')?.text||''
        : ''
    }));
`;
const newHistory = '';
indexText = replaceOnce(indexText, oldHistory, newHistory, 'remove outbound history construction');
indexText = replaceOnce(indexText, '      history:recent,\n', '      history:[],\n', 'pass empty history');

const oldPersist = `    if(!persist||!privateOwner)return value;
    // 值未变化时不写盘。
    if(JSON.stringify(stored??null)===JSON.stringify(value??null))
      return value;
    featureState.localPersonaState||={};
    featureState.localPersonaState[id]=value;
    if(!saveFeatures()){
      log('local persona outfit state persistence failed');
    }
    return value;
`;
const newPersist = `    if(!persist||!privateOwner)return value;
    // 只有明确号主换装或可靠日程服装，且 outfit 非空时才允许持久化。
    const persistableSource =
      value?.source==='owner-request'||value?.source==='schedule';
    if(!persistableSource||!String(value?.outfit||'').trim())
      return value;
    // 只有五个语义字段全部一致，才判定值未变化。
    const samePersonaState=(a,b)=>['day','outfit','headwear','source','sceneKey']
      .every(key=>Object.is(a?.[key],b?.[key]));
    if(samePersonaState(stored,value))
      return value;
    const stateMap=featureState.localPersonaState||={};
    const hadPrevious=Object.prototype.hasOwnProperty.call(stateMap,id);
    const previous=stateMap[id];
    stateMap[id]=value;
    if(!saveFeatures()){
      if(hadPrevious)stateMap[id]=previous;
      else delete stateMap[id];
      log('local persona outfit state persistence failed; memory state restored');
    }
    return value;
`;
indexText = replaceOnce(indexText, oldPersist, newPersist, 'replace persistence block');
fs.writeFileSync(indexPath, restore(indexText, indexEol), 'utf8');

let consoleText = fs.readFileSync(consolePath, 'utf8');
const consoleEol = consoleText.includes('\r\n') ? '\r\n' : '\n';
consoleText = normalize(consoleText);

const oldAct = `    async function act(action,extra){var r=await api('POST','/im-bridge/features/memory-hub',Object.assign({action,key:hubSelection},extra||{}));hubPreview=r.memoryHub;if(action==='search')hubSearchResult=r.result?.text||'未找到相关来源';renderPane();}
`;
const newAct = `    async function act(action,extra){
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
consoleText = replaceOnce(consoleText, oldAct, newAct, 'replace console act');
fs.writeFileSync(consolePath, restore(consoleText, consoleEol), 'utf8');

console.log('PATCH_APPLIED');
