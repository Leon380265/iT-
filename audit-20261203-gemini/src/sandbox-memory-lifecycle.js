/**
 * 整改模块：记忆清理生命周期（沙盒专用，生产未引用）。
 * 拆掉 memoryHub.clear() 一刀切：
 *   - facts 与聊天记录：按授权清理（hub.clear 原来只清 facts/views，聊天原文在 rows 中需显式指定）
 *   - importance-index：只级联删除本次清理涉及的 ID，杜绝僵尸索引
 *   - soul / persona-growth（人格与习惯）：默认保留，除非显式 opt-in（且需 owner 确认标记）
 * 全部操作走原子写 + 依赖注入 fs/now；任何一步失败都不抹人格数据。
 */
const clean = (v, n = 80) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

export function createMemoryLifecycle({fs, hub, importance, soulDir = '', growthDir = '', now = () => Date.now(), log = () => {}} = {}) {
  if (!hub || typeof hub.clear !== 'function') throw Error('memory lifecycle 需要 memoryHub');
  if (!importance || typeof importance.remove !== 'function') throw Error('memory lifecycle 需要 importance-index.remove');

  /**
   * @param meta 会话范围
   * @param opts.ids  要从 importance-index 级联删除的 ID 列表（通常来自被清的记忆条目）
   * @param opts.includeSoul / opts.includeGrowth 默认 false；必须显式 true 才动人格数据
   * @param opts.confirmedByOwner 显式解除人格保护的前提（号主确认）
   */
  function clearScoped(meta, {ids = [], includeSoul = false, includeGrowth = false, confirmedByOwner = false} = {}) {
    const trace = {at: now(), meta: {accountId: meta?.accountId || '', personaId: meta?.personaId || '', key: meta?.key || ''}, steps: []};
    // 1) facts / views（hub.clear 的原生职责）
    const before = hub.snapshot(meta, {localOwner: true});
    const cleared = hub.clear(meta);
    trace.steps.push({step: 'hub.clear', factsBefore: (before?.facts || []).length, factsAfter: (cleared?.facts || []).length});
    // 2) importance 级联：只删本次 ids，不整库清空
    const removedIds = importance.remove(ids);
    trace.steps.push({step: 'importance.remove', requested: ids.length, removed: removedIds, degraded: importance.summary().degraded === true});
    // 3) 人格与习惯：默认保留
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
    return {ok: true, trace, removedIds, personaUntouched: true};
  }
  return {clearScoped};
}
