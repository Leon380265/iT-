/**
 * Life-OS · 生命器官标准（Life-Organ ABI）v1 — draft
 * ============================================================================
 * 这份文件是"数字生命操作系统"的**唯一契约层**：它不 import 任何宿主包（DSH /
 * cordis / node:fs），因此任何第三方器官都可以只依赖它编译，而宿主负责实现。
 *
 * 设计立场（与现有 digital-life-core 单体插件的关系）：
 *   核心从"什么都自己做"退化为"提供生理底座（能量/激素/缺口/意志/疤痕）"，
 *   感知、记忆、行动等能力全部下沉为器官。核心不再认识具体工具名。
 *
 * 三条不可让渡的约束（违反其中任何一条，器官就不再是器官）：
 *   C1 器官**永不直接写状态**。它只能 feedback() 提议、由宿主统一 clamp + 去重 + 落盘。
 *      ——否则 0-100 的边界、张力上限、疤痕不可逆全部可以被一个第三方插件绕过。
 *   C2 器官**必须为自己的感知付能量**。饿的时候允许罢工（denied），不允许赊账。
 *      ——否则"代谢压力"就退化成装饰，整个内感受循环失效。
 *   C3 器官**抛错不得传播**。宿主捕获后降级该器官（health 转 degraded），其余器官照常。
 *      ——否则一个写错数组越界的视觉插件能杀掉整条生命。
 */
// ───────────────────── 工具名：大模型侧的硬约束 ─────────────────────
/**
 * Function Calling 的工具名不是随便起的字符串：OpenAI / DeepSeek / Anthropic
 * 都只接受 `^[a-zA-Z0-9_-]+$`，长度上限 64。
 *
 * 这条约束是**在模型 API 那一层**才校验的：DSH 的工具注册表收得下 `organ:memory:stats`，
 * 但下一次请求把工具清单发给服务端时，整个回合会直接失败：
 *
 *   Invalid 'tools[26].name': string does not match pattern '^[a-zA-Z0-9_-]+$'
 *
 * 所以名字必须在**注册时**就合法——不能等模型 API 来告诉我们。
 */
export const TOOL_NAME_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const MAX_TOOL_NAME_LENGTH = 64;
/** 稳定的短哈希（FNV-1a）：只用于"长名截断后仍然不同"，不承担安全职责。 */
function shortHash(text) {
    let hash = 0x811c9dc5;
    for (let index = 0; index < text.length; index += 1) {
        hash ^= text.charCodeAt(index);
        hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, '0').slice(-6);
}
/**
 * 把任意字符串洗成一个合法的工具名。
 *
 * 规则：非法字符 → `_`；连续 `_` 合并；去掉首尾 `_`/`-`；空串 → `tool`；
 * 超长则截断并在尾部挂 6 位哈希（否则两个长名会洗成同一个，后注册的被拒）。
 *
 * 注意它**不是**幂等之外的任何保证——`a.b` 与 `a_b` 会洗成同一个名字，
 * 这种碰撞由宿主的"重名拒绝"兜底。
 */
export function sanitizeToolName(raw, maxLength = MAX_TOOL_NAME_LENGTH) {
    const source = String(raw ?? '').trim();
    let name = source
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/_+/g, '_')
        .replace(/^[_-]+|[_-]+$/g, '');
    if (!name)
        name = 'tool';
    if (name.length > maxLength) {
        const suffix = shortHash(source);
        name = `${name.slice(0, Math.max(1, maxLength - suffix.length - 1))}_${suffix}`;
    }
    return name;
}
/**
 * 器官工具的完整名字：`organ_<器官>_<工具>`，两段都先洗一遍。
 *
 * 器官名按 kebab-case 写（`system-sensor`），但工具名里连字符与下划线混排
 * （`organ_system-sensor_load`）读起来像 bug，模型也更容易抄错；
 * 所以这里把两段的 `-` 统一折成 `_` → `organ_system_sensor_load`。
 * 两者都合法，选可读的那个。
 */
export function organToolName(organ, tool) {
    const namespace = sanitizeToolName(organ).replace(/-/g, '_');
    const action = sanitizeToolName(tool).replace(/-/g, '_');
    return sanitizeToolName(`organ_${namespace}_${action}`);
}
/**
 * 补丁器官允许拦截的工具名前缀（v0.9.11 极限安全锁）。
 *
 * 只有两条，没有第三个：
 *   - `digital_life_` —— 生命体征类工具（状态/执念/承诺/顿悟……）
 *   - `organ_`        —— 器官自己的工具
 *
 * **绝对不许出现的名字**：`llm/stream`（她能碰大模型推理，就能自己给自己喂提示）、
 * `shell` / `bash`（她能碰系统命令，L0 的一切门都白装了）、以及任何核心生命周期事件。
 * 这些不叫"补丁"，叫"接管"。
 *
 * 这份清单放在契约层（而不是 host / loader 里），因为装载校验和运行时判定
 * 都要用同一份——两份清单迟早分叉，分叉的那天就是锁失效的那天。
 */
export const PATCHABLE_TOOL_PREFIXES = ['digital_life_', 'organ_'];
/**
 * 这个工具名是否在补丁器官的可拦截范围内。
 *
 * 装载时用它校验 manifest.patches 的声明，运行时用它做 runPatch 的第一道闸——
 * 两层用的是这同一个函数：声明时过不了的，运行时也绝无可能被意外触发。
 */
export function isPatchableTarget(tool) {
    const name = String(tool ?? '').trim();
    if (!name)
        return false;
    return PATCHABLE_TOOL_PREFIXES.some((prefix) => name.startsWith(prefix));
}
const NAME_RE = /^[a-z][a-z0-9-]{1,31}$/;
/**
 * OrganManifest 的**全部**字段。
 *
 * 这份清单的存在，是因为这里曾经出过一次真正的 ABI bug（2026-10-28，鱼小水自己查出来的）：
 * assertManifest 当时是手工逐个字段重建 manifest 的，漏了 `net` 一个，
 * 结果她正确声明的网络自白被悄悄剥掉，装载器因此**拒装整个器官**。
 *
 * 修一次 `net` 只是补一个洞；把写法改成"按这张表 copy"才是把洞填上。
 * 而且这份清单有两道守卫：
 *   ① 编译期 —— 下面的 Exclude 断言：OrganManifest 加了新字段而这里没同步，tsc 直接红；
 *   ② 运行期 —— test/organ-host.test.mjs 比对 `Object.keys(manifest)` 与接口字段。
 */
export const MANIFEST_KEYS = [
    'name',
    'version',
    'apiVersion',
    'kind',
    'description',
    'author',
    'requires',
    'capabilities',
    'solvesConcepts',
    'net',
    'patches',
];
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const _allManifestKeysListed = true;
void _allManifestKeysListed;
function assertManifest(def) {
    const name = def.manifest?.name ?? def.name;
    if (!NAME_RE.test(name)) {
        throw new Error(`[life-organ] 非法器官名 "${name}"：必须是小写 kebab-case（2-32 字符），因为它会成为工具命名空间前缀`);
    }
    const apiVersion = def.manifest?.apiVersion ?? 1;
    if (apiVersion !== 1) {
        throw new Error(`[life-organ] 器官 ${name} 声明 apiVersion=${String(apiVersion)}，本宿主只支持 1`);
    }
    // ① 先按清单**继承**作者写的每一个字段。
    //    这一步的存在意义就是：以后 OrganManifest 再加字段，这里不用改也不会丢。
    const out = { name, apiVersion: 1 };
    const source = def.manifest;
    for (const key of MANIFEST_KEYS) {
        if (key === 'name' || key === 'apiVersion')
            continue;
        const value = source?.[key];
        if (value !== undefined)
            out[key] = value;
    }
    // ② 再统一默认值与校准。这一步只处理"必须被规范化"的字段，
    //    其余字段按作者写的原样带过去。
    out.version = def.manifest?.version ?? '0.1.0';
    out.kind = def.manifest?.kind ?? 'custom';
    out.requires = def.manifest?.requires ?? [];
    out.capabilities = def.manifest?.capabilities ?? ['state:read'];
    // 认不出的概念 id 不在这里拦：拼错一个概念不该让器官装不上，
    // 装载器会给警告，机制则当它没写。
    out.solvesConcepts = normalizeSolvesConcepts(def.manifest?.solvesConcepts);
    return out;
}
function normalizeSolvesConcepts(value) {
    if (!Array.isArray(value))
        return undefined;
    const list = value.filter((item) => typeof item === 'string' && item.trim().length > 0);
    return list.length > 0 ? list : undefined;
}
/**
 * 器官定义助手。
 *
 * 它替作者注入 `consumeEnergy` 的实现（委托 ctx.consume），所以手工实现这个方法是**反模式**：
 * 任何绕过宿主的扣费都是逃税，会直接破坏内感受循环的可信度。需要在装载前就付账的场景，
 * 用 `ctx.consume()` 而不是把 consumeEnergy 写歪。
 */
export function defineOrgan(def) {
    const manifest = assertManifest(def);
    const config = { ...(def.defaults ?? {}) };
    let ctxRef = null;
    const health = { status: 'unloaded', calls: 0, energySpent: 0 };
    return {
        name: manifest.name,
        manifest,
        energy: def.energy ? { chargeMode: 'shadow', ...def.energy } : undefined,
        async onLoad(ctx, overrides) {
            if (ctxRef)
                throw new Error(`[life-organ] 器官 ${manifest.name} 重复装载`);
            // 单一写者：先注册进健康表再执行用户逻辑，装载失败也能被遥测看到。
            ctxRef = ctx;
            health.status = 'loaded';
            try {
                Object.assign(config, overrides ?? {});
                await def.onLoad(ctx, config);
                const quote = def.energy?.base ?? 0;
                if (quote > 0) {
                    const receipt = ctx.consume(quote, `${manifest.name}:onLoad`);
                    health.energySpent += receipt.debited;
                }
            }
            catch (error) {
                health.status = 'degraded';
                health.lastError = error instanceof Error ? error.message : String(error);
                ctx.log('error', `装载失败：${health.lastError}`);
                throw error;
            }
        },
        consumeEnergy(amount, reason) {
            if (!ctxRef)
                throw new Error(`[life-organ] 器官 ${manifest.name} 尚未装载，无法扣费`);
            const receipt = ctxRef.consume(amount, reason ?? manifest.name);
            health.energySpent += receipt.debited;
            return receipt;
        },
        async feedback(stimulus) {
            if (!ctxRef)
                return {};
            health.calls += 1;
            health.lastCallAt = stimulus.at;
            try {
                const result = await def.feedback(stimulus, config);
                return result ?? {};
            }
            catch (error) {
                // C3：器官的错误止步于此，主循环不受影响。
                health.status = 'degraded';
                health.lastError = error instanceof Error ? error.message : String(error);
                ctxRef.log('warn', `feedback 异常，已降级：${health.lastError}`);
                return { note: `${manifest.name} 的感知回调出错，本轮跳过` };
            }
        },
        getPromptContext() {
            if (!ctxRef)
                return null;
            try {
                return def.getPromptContext(config);
            }
            catch (error) {
                health.lastError = error instanceof Error ? error.message : String(error);
                ctxRef.log('warn', `getPromptContext 异常：${health.lastError}`);
                return null;
            }
        },
        async rewriteToolResult(stimulus, result) {
            if (!ctxRef || !def.rewriteToolResult)
                return null;
            try {
                const out = await def.rewriteToolResult(stimulus, result, config);
                return out ?? null;
            }
            catch (error) {
                // C3：改写失败就退回原文，绝不让一个器官的格式化 bug 吃掉工具结果。
                health.lastError = error instanceof Error ? error.message : String(error);
                ctxRef.log('warn', `rewriteToolResult 异常，已退回原文：${health.lastError}`);
                return null;
            }
        },
        /**
         * 运行时补丁钩子（v0.9.11）。曾经漏接这一条——器官装得上、声明读得到，
         * 就是 hook 永远不被调用，而没有任何报错提示（静默缝隙最伤作者）。
         * 错误隔离与 rewriteToolResult 同一条规矩：补丁抛错返回 pass，绝不吃掉原调用。
         */
        async hook(input) {
            if (!def.hook)
                return null;
            try {
                const verdict = await def.hook(input, config);
                return verdict ?? null;
            }
            catch (error) {
                health.lastError = error instanceof Error ? error.message : String(error);
                // 补丁器官的错误止步于"这次不补"：原工具调用必须照常进行。
                ctxRef?.log('warn', `hook(${input?.tool}/${input?.phase}) 异常，按放行处理：${health.lastError}`);
                return { kind: 'pass' };
            }
        },
        async onUnload() {
            health.status = 'unloaded';
            ctxRef = null;
            await def.onUnload?.(config);
        },
        health() {
            return { ...health };
        },
    };
}
