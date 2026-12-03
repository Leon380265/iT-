/**
 * 连续生活模块 3/3 · 情绪决策拦截（沙盒专用，生产未引用）
 * 在主动互动（发消息）之前做最后一道门：DLC 状态 cortisol 极高 或 能量不足 → 拦截。
 * DLC 状态在沙盒里用假数据模拟（cortisol/energy 0..1），不接真实 DLC。
 * 纯函数 + 可选审计日志；拦截时返回 allow:false，调用方据此不发消息。
 */
const clamp = (v, d = 0.5) => Number.isFinite(Number(v)) ? Math.min(1, Math.max(0, Number(v))) : d;

export function moodGate({cortisolHigh = 0.8, energyLow = 0.3} = {}) {
  const hi = clamp(cortisolHigh, 0.8), lo = clamp(energyLow, 0.3);
  /**
   * @param dlc 假 DLC 状态 {cortisol, energy}
   * @param context {kind:'proactive'|'reply', to:''} 只拦主动发起，回复不拦（任务书限定"主动互动"）
   */
  function decide({dlc = {}, context = {}} = {}) {
    const cortisol = clamp(dlc.cortisol, 0), energy = clamp(dlc.energy, 1);
    if (context.kind && context.kind !== 'proactive') {
      return {allow: true, reason: '非主动互动不拦截', cortisol, energy, at: Date.now()};
    }
    if (cortisol >= hi) return {allow: false, reason: 'cortisol 极高，暂停主动发送', cortisol, energy, at: Date.now()};
    if (energy <= lo) return {allow: false, reason: '能量不足，暂停主动发送', cortisol, energy, at: Date.now()};
    return {allow: true, reason: '状态正常', cortisol, energy, at: Date.now()};
  }
  /** 模拟一次"主动发送"：拦截时绝不调用 send，返回审计记录。 */
  function attemptSend({dlc = {}, send, context = {kind: 'proactive'}} = {}) {
    const d = decide({dlc, context});
    if (!d.allow) return {sent: false, gate: d, sentPayload: null};
    if (typeof send !== 'function') return {sent: false, gate: {...d, allow: false, reason: '未提供发送函数'}, sentPayload: null};
    const payload = send();
    return {sent: true, gate: d, sentPayload: payload ?? null};
  }
  return {decide, attemptSend, thresholds: {cortisolHigh: hi, energyLow: lo}};
}
