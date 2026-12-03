/**
 * 整改模块：记忆清理生命周期（沙盒专用，生产未引用）。
 * 拆掉 memoryHub.clear() 一刀切：
 *   - facts 与聊天记录：按授权清理
 *   - importance-index：级联删除本次清理涉及的 ID，杜绝僵尸索引
 *   - soul / persona-growth（人格与习惯）：默认保留，除非显式 opt-in（且需 owner 确认标记）
 *
 * Gemini 终审整改（级联清理断层）：
 *   1. IDs 不再依赖外部传入：hub.clear 之前先从 snapshot 的 facts 里查出该范围全部 fact ID
 *      （含每条 fact 的 source.messageIds 溯源消息 ID），外部 opts.ids 仅作补充。
 *   2. 级联顺序倒转：importance.remove(ids) 必须先于 hub.clear 执行。
 *   3. degraded 阻断：importance.remove 遇索引损坏直接抛异常，hub.clear 不会被执行，
 *      防止"事实已删、索引残留"的孤儿索引。
 */
const clean = (v, n = 80) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

/** 从 facts 条目收集全部关联 ID：对象条目取 id + source.messageIds；字符串条目直接采用。 */
export function collectFactIds(facts) {
  const ids = new Set();
  for (const item of Array.isArray(facts) ? facts : []) {
    if (item == null) continue;
    if (typeof item === 'string' || typeof item === 'number') { ids.add(String(item)); continue; }
    if (typeof item !== 'object') continue;
    if (item.id != null) ids.add(String(item.id));
    const msgIds = item?.source?.messageIds;
    if (Array.isArray(msgIds)) for (const m of msgIds) if (m != null) ids.add(String(m));
  }
  return [...ids];
}

export function createMemoryLifecycle({fs, hub, importance, soulDir = '', growthDir = '', now = () => Date.now(), log = () => {}} = {}) {
  if (!hub || typeof hub.clear !== 'function') throw Error('memory lifecycle 需要 memoryHub');
  if (!importance || typeof importance.remove !== 'function') throw Error('memory lifecycle 需要 importance-index.remove');

  /**
   * @param meta 会话范围
   * @param opts.ids 额外要级联删除的 ID（补充项；主来源是内部从 facts 查出的 ID）
   * @param opts.includeSoul / opts.includeGrowth 默认 false；必须显式 true 才动人格数据
   * @param opts.confirmedByOwner 显式解除人格保护的前提（号主确认）
   * @throws importance 索引 degraded 时抛出，hub.clear 不执行
   */
  function clearScoped(meta, {ids: extraIds = [], includeSoul = false, includeGrowth = false, confirmedByOwner = false} = {}) {
    const trace = {at: now(), meta: {accountId: meta?.accountId || '', personaId: meta?.personaId || '', key: meta?.key || ''}, steps: []};
    // 1) 快照：在动手之前查出该范围全部 fact ID（含溯源 messageIds）
    const before = hub.snapshot(meta, {localOwner: true});
    const internalIds = collectFactIds(before?.facts);
    const allIds = [...new Set([...internalIds, ...extraIds.map(String)])];
    trace.steps.push({step: 'collect-ids', factsBefore: (before?.facts || []).length, internalIds: internalIds.length, extraIds: extraIds.length, total: allIds.length});
    // 2) importance 级联（必须先于 hub.clear）：degraded 时 remove 抛异常 → 直接冒出，hub.clear 不会执行
    const removedIds = importance.remove(allIds);
    trace.steps.push({step: 'importance.remove', requested: allIds.length, removed: removedIds, degraded: importance.summary().degraded === true});
    // 3) facts / views：级联成功后才清
    const cleared = hub.clear(meta);
    trace.steps.push({step: 'hub.clear', factsAfter: (cleared?.facts || []).length});
    // 4) 人格与习惯：默认保留
    let soulRemoved = 0, growthRemoved = 0;
    if ((includeSoul || includeGrowth) && !confirmedByOwner) {
      log('life-cycle: 人格数据清理被拒（缺号主确认）');
      trace.steps.push({step: 'persona-protect', reason: 'confirmedByOwner=false'});
    } else if (confirmedByOwner) {
      // 显式授权也只是"可清理"能力预留：沙盒无真实人格数据在此路径，不做删除。
      trace.steps.push({step: 'persona-opt-in', includeSoul, includeGrowth, note: '沙盒实现只记录意图，不实际删除人格数据'});
    } else {
      trace.steps.push({step: 'persona-preserve', soul: soulDir || '(none)', growth: growthDir || '(none)'});
    }
    trace.personaUntouched = true;
    log('life-cycle clearScoped: ' + JSON.stringify(trace));
    return {ok: true, trace, collectedIds: internalIds, removedIds, personaUntouched: true};
  }
  return {clearScoped};
}
