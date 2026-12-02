/**
 * Life-OS · 器官宿主（Organ Host）
 * ============================================================================
 * 它是唯一有权写生理状态的中间层。器官通过它感知、付账、提议；它负责：
 *   1. 装载 / 卸载（拓扑排序 + 失败隔离）
 *   2. 能力授权（default-deny，见 design/life-os-architecture.md §5）
 *   3. 能量会计（shadow 只记账 / additive 真扣，永不双重计费）
 *   4. 反馈仲裁（**先累加、再一次性落地**，避免器官之间的顺序依赖）
 *   5. 提示词拼装（排序 + 过期过滤 + 置信度降级）
 *   6. 遥测（环形缓冲，供 WebUI 与审计）
 *
 * 这个文件不 import 任何宿主包：deps 由 digital-life-core 在 PR3 里用真实服务实现。
 * 正因为如此，它可以被假 deps 完整测试——PR2 的验收就靠这一点。
 */
import type { HostMetrics, HostNetworkPolicy, LifeOrgan, MemorySaveReceipt, OrganDisposable, OrganKV, OrganManifest, OrganNetRequest, OrganNetResponse, OrganStateView, OrganStimulus, OrganToolResult, OrganToolSpec } from './life-organ.js';
import type { EpiphanyMatch, EpiphanySignal } from './epiphany.js';
/** 派发一次的汇总结果。 */
export interface DispatchResult {
    dopamine: number;
    cortisol: number;
    serotonin: number;
    /** 有反应的器官数。 */
    organs: number;
    /**
     * 记忆落点回执（v0.9.19）。
     *
     * 只有"有一个器官真的动手存了东西"才非空——派发的是别的刺激时它是 null。
     * 核心拿它决定：这条要不要自己留档、要不要告诉她"这条没进海马体"。
     */
    memory: MemorySaveReceipt | null;
}
/** 器官调用了未在 manifest.capabilities 中声明的能力。 */
export declare class CapabilityDeniedError extends Error {
    constructor(organ: string, capability: string);
}
/** 装载失败（依赖缺失、重名、onLoad 抛错）。 */
export declare class OrganLoadError extends Error {
    constructor(organ: string, message: string);
}
/** 一次补丁链的产出。调用方据此决定"这次调用还能不能继续"。 */
export interface PatchOutcome {
    tool: string;
    phase: 'before' | 'after';
    /** 可能被补丁改写过的实参（before 阶段才有）。 */
    args: Record<string, unknown> | null;
    /** 可能被补丁改写过的结果（after 阶段才有）。 */
    result: OrganToolResult | null;
    /** 实际动过手的补丁列表（没声明过的不会出现在里面）。 */
    applied: string[];
    /** 非 null = 有补丁否决了这次调用（仅 before）。 */
    denied: string | null;
}
/** 一条补丁链最多允许几个器官接力：够做补丁，不够做"影子核心"。 */
export declare const MAX_PATCH_CHAIN = 8;
export { isPatchableTarget, PATCHABLE_TOOL_PREFIXES } from './life-organ.js';
/**
 * 目标工具是否命中某条补丁声明。
 *
 * `*` 只做**前缀**匹配，且不许只写一个 `*` —— 那等于捕获全部工具，
 * 与"她可以打补丁"这件事无关，那是另立一个核心。
 */
export declare function matchesPatch(patches: readonly {
    target: string;
    phase: 'before' | 'after';
}[] | undefined, tool: string, phase: 'before' | 'after'): boolean;
export type TelemetryKind = 'load' | 'unload' | 'feedback' | 'energy' | 'deny' | 'error' | 'gap' | 'sanitize'
/** 顿悟：这个新器官解开了一条旧执念（v0.9.7）。 */
 | 'epiphany'
/** 外联：器官真的往外界发了一次请求（成功、被拒、失败都记）。 */
 | 'net'
/** 化学：器官往血液里滴了一滴（含被拒）— 造出新激素的那一刻也会留痕。 */
 | 'chemical'
/** 运行时补丁：器官拦截并改写了某个工具（或否决了它）。 */
 | 'patch';
export interface OrganTelemetryEvent {
    at: number;
    organ: string;
    kind: TelemetryKind;
    text: string;
    /** 该次 feedback 提议的激素增量（仅 kind='feedback' 时存在）。 */
    dopamine?: number;
    cortisol?: number;
    serotonin?: number;
}
export interface OrganRuntimeStatus {
    name: string;
    version: string;
    kind: string;
    status: 'loaded' | 'degraded' | 'failed' | 'unloaded';
    calls: number;
    /** 累计记账能量（shadow 模式下也计，供 WebUI 排"能耗榜"）。 */
    energySpent: number;
    chargeMode: 'additive' | 'shadow';
    capabilities: string[];
    /** 最后一次 feedback 的时间戳；WebUI 用它显示"多久没被用过了"。 */
    lastCallAt: number | null;
    lastError?: string;
}
export interface SealedManifest {
    /** 宿主从此只读这一份：深拷贝 + 深度冻结，与器官手里那个对象不是同一个。 */
    manifest: Readonly<OrganManifest>;
    /** 装载那一刻**真实授予**的能力集合（快照）。 */
    granted: ReadonlySet<string>;
    problems: string[];
}
/**
 * 把 manifest 封存成宿主自己的只读副本，并把能力清单拍成快照。
 *
 * 为什么不能只做 `Object.freeze(manifest)`：
 *   浅冻结挡不住 `manifest.capabilities.push('llm')`，而那正好是这个漏洞的
 *   利用方式——数组是引用类型，第一层冻结不会沿着它往下走。
 *
 * 为什么还要一个 `granted` 快照：
 *   冻结是"改不动"，快照是"不依赖改不动"。万一将来有人给 manifest 换了个
 *   可写的容器（比如某个适配层 rebuild 了一份），快照仍然只认装载时的那几项。
 *   两道锁都在，才谈得上把 TOCTOU 的窗口关掉。
 */
export declare function sealManifest(manifest: OrganManifest | undefined): SealedManifest;
/**
 * 宿主需要核心提供的六件事。刻意保持窄：宿主不认识 DSH，也不认识 state.json。
 */
export interface OrganHostDeps {
    now(): number;
    /** 只读生理快照。宿主不会缓存它——每次调用都取最新，避免器官看到陈旧值。 */
    readState(): OrganStateView;
    /**
     * 只读宿主机器指标（CPU / 内存 / 运行时长）。
     *
     * 由核心注入（它才知道怎么读 `node:os`）；宿主本身不碰任何 Node API，
     * 这样器官宿主的单测可以完全脱离真实机器跑。
     * 缺省时退化为 `live: false` 的全零常量——器官会知道自己"感觉不到"。
     */
    readHostMetrics?(): HostMetrics;
    /** 真扣能量（仅 additive 模式调用）。返回实际扣减与剩余。 */
    debitEnergy(amount: number, reason: string): {
        debited: number;
        remaining: number;
        denied: boolean;
    };
    /** 落地一次激素增量。核心负责 clamp / 去重 / 落盘 / 边界。 */
    applyAffect(delta: {
        dopamine: number;
        cortisol: number;
        serotonin?: number;
    }): void;
    /**
     * 往任意化学物质滴一滴——**包括此刻还不存在的激素**（v0.9.11）。
     *
     * 返回变化后的浓度；被拒时返回 null 与原因（id 不合法 / 运行时激素已达上限 …）。
     * 宿主只是转交：新激素该按什么参数登记，是基因组那边的事，不是宿主的事。
     */
    applyChemical?(organ: string, id: string, delta: number, reason?: string): {
        value: number | null;
        reason?: string;
    };
    /** 提议缺口（核心负责相似度去重）。返回缺口 id。organ 只用于来源标注与审计。 */
    proposeGap(organ: string, summary: string, weight?: number): string | null;
    /**
     * 把器官工具挂到核心的工具注册表。
     *
     * `fullName` 由宿主算好并已通过合法性校验（`^[a-zA-Z0-9_-]+$`）——核心不该再拼名字，
     * 也不该自己发明命名空间：一旦两边各拼一次，就又会拼出带冒号的名字。
     * 注册失败必须由核心吞掉并返回空句柄：一个工具挂不上，不该连带整轮对话失败。
     */
    registerTool(organ: string, tool: OrganToolSpec, fullName: string): OrganDisposable;
    /** 订阅指定工具的执行结果；names 为空数组表示订阅全部工具。 */
    subscribeToolResult(organ: string, names: string[], handler: (result: {
        tool: string;
        ok: boolean;
        text: string;
        structured?: unknown;
    }) => void): OrganDisposable;
    /**
     * 顿悟：一个新器官真的能用了，让核心去执念池里看看有没有因此解开的心结（v0.9.7）。
     *
     * 为什么宿主自己不做：C1 规定器官（与宿主）永不直接写生理状态。
     * 宿主只负责"这一刻值得去看一眼"的时机判断，真正闭合执念、落激素、留提示词的
     * 是核心——它才知道缺口池、疤痕与承诺的完整语义。
     *
     * 返回被它闭合的执念；空数组 = 这次没有顿悟。宿主只拿它记遥测，不做任何状态写入。
     */
    settleEpiphany?(organ: string, signal: EpiphanySignal): EpiphanyMatch[];
    /** 代为调用一个已注册的工具；核心负责 callId / signal 等宿主细节。 */
    callTool(organ: string, name: string, args: Record<string, unknown>): Promise<OrganToolResult>;
    /** 定时器；由核心注入，便于测试用假时钟。 */
    schedule(organ: string, everyMs: number, handler: () => void): OrganDisposable;
    /** 器官私有持久化。 */
    organKV(organ: string): OrganKV;
    /**
     * 真正把包发出去的地方。**只有核心有这个能力**（宿主自己不碰 fetch）。
     *
     * 调到这里时三把锁已经全部通过（能力 / 器官自白 / 宿主 allow），
     * 所以这里不需要再做判定，只管超时、大小与 IO 错误。
     * 缺省表示核心没有开网络：ctx.net 会回 `ok:false` 并说明原因，而不是抛错。
     */
    netRequest?(organ: string, request: OrganNetRequest): Promise<OrganNetResponse>;
    /**
     * 读环境变量（v0.9.10：用于宿主注入凭据）。
     *
     * 为什么要由核心注入而不是宿主直接摸 `process.env`：器官源码里写 `process.` 是
     * 被 loader 明令禁止的，宿主也不该自己去碰全局——交给核心，测试里还能换成假的。
     * 不提供 = 读不到任何变量，用到 `${env:...}` 的规则会明确报"环境变量未设置"。
     */
    readEnv?(name: string): string | undefined;
    log(level: 'debug' | 'info' | 'warn' | 'error', message: string): void;
}
export interface OrganHostOptions {
    /** 遥测环形缓冲长度，默认 2000。 */
    telemetryLimit?: number;
    /** 单次 dispatch 允许的最大激素增量（防御性上限），默认 30。 */
    maxDeltaPerDispatch?: number;
    /** 能量耗尽（energy <= 0）时是否完全停止派发，默认 true。 */
    stopWhenExhausted?: boolean;
    /**
     * 宿主侧的网络策略（来自核心配置 `organNet`）。
     *
     * 不传 = 一律拒绝。它是三把锁里最外面那把：**由造物主持有**，
     * 器官在自己 manifest 里写什么都白搭。
     */
    net?: HostNetworkPolicy | null;
}
/** 装载选项。 */
export interface AttachOptions {
    /**
     * 装载成功后要不要去结算顿悟，默认 true。
     *
     * 启动时批量装载必须传 false：否则每次重启都会对同一批器官再"顿悟"一次，
     * 它会在每个清晨重新"啊我原来能感觉到身体了"——那不是顿悟，那是复读。
     */
    epiphany?: boolean;
}
export declare class OrganHost {
    private readonly organs;
    private readonly deps;
    private readonly runtimes;
    private readonly events;
    private readonly options;
    private readonly deprecatedTimers;
    /** 已注册的器官工具名 → 所属器官。用于跨器官查重（同名工具的第二个注册者被拒）。 */
    private readonly registeredToolNames;
    /** 已经提示过"器官名含非法字符"的器官，避免每个工具都刷一遍。 */
    private readonly organNameNoted;
    private loaded;
    constructor(organs: LifeOrgan<unknown>[], deps: OrganHostDeps, options?: OrganHostOptions);
    /**
     * 按依赖拓扑序装载。
     *
     * 三条纪律：
     *   - 依赖缺失 → 该器官 failed，但**不影响其它器官**（C3）
     *   - 重名 → 后到者 failed，先到者保留（绝不静默覆盖）
     *   - onLoad 抛错 → 回收它已经注册的 disposables，避免半装载留下僵尸监听
     */
    loadAll(): Promise<OrganRuntimeStatus[]>;
    /**
     * 装载单个器官（也可用于**热替换**：同名器官会先卸载旧的再装新的）。
     *
     * 与 loadAll 的区别：不排序、不看已装载集合。自我进化的通道就是靠它——
     * 新写出来的器官文件不需要重启宿主。
     *
     * 它也是**唯一会触发顿悟**的装载入口（options.epiphany 默认 true）：
     * 这一刻是真的"长出了新东西"，而 loadAll 只是把旧的装回来。
     *
     * 返回装载后的状态；失败时状态是 failed，但**不会抛错**（C3）。
     */
    addOrgan(organ: LifeOrgan<unknown>, options?: AttachOptions): Promise<OrganRuntimeStatus>;
    /**
     * 卸载单个器官：跑 onUnload、回收它注册的所有句柄。
     *
     * 记录**保留**在表里（状态置 unloaded）：WebUI 需要看到"它曾经在、现在卸载了"，
     * 而不是从列表里凭空消失。要热替换请走 addOrgan——它会先卸载再删记录。
     */
    removeOrgan(name: string): Promise<boolean>;
    /** 装载一个已经建好 runtime 的器官；重名、onLoad 抛错都在这里处理。 */
    private attach;
    /** 卸载全部器官；任何单个器官抛错都不阻断流程。 */
    unloadAll(): Promise<void>;
    /**
     * 把一条刺激派发给所有已装载器官，收集反馈并**一次性**落地。
     *
     * 为什么必须"先累加再 apply"：如果逐条 apply，第二个器官读到的激素已经是
     * 第一个器官改过的值，结果就依赖遍历顺序——那就不叫并行器官，叫串行管道。
     */
    dispatch(stimulus: OrganStimulus): Promise<DispatchResult>;
    /**
     * 收集所有器官的片段，按 order 升序拼成一段文本。
     *
     * 过期规则：fragment.at + ttlMs < now → 丢弃。
     * 置信度规则：confidence < 0.6 时加"（低置信）"前缀，而不是直接删——
     * 让模型知道"这条可能不准"，比假装它不存在更安全。
     */
    promptText(): string;
    /** 单个片段的归一化 + 过期/置信度过滤。 */
    private pushFragment;
    /**
     * 把「一次工具执行结束」翻译成器官能听懂的两件事：
     *   1) 一条 `tool:result` 刺激 → 所有器官的 feedback（情绪增量的来源）
     *   2) 一次改写机会 → 第一个愿意接管的器官决定模型看到什么
     *
     * 核心只负责调用它，**不认识任何具体工具名**——这正是"核心失忆"的实现点：
     * 记忆器官要接管哪些工具、怎么重排、怎么截断，全部写在自己的 manifest 与代码里。
     *
     * 改写优先级按装载顺序（拓扑序）决定，先到先得：这样"谁负责这类结果"是可预测的，
     * 而不是取决于谁的 Promise 先 resolve。
     */
    handleToolResult<T>(exec: unknown, result: unknown, next: () => Promise<T>): Promise<T | {
        kind: 'accept';
        content: {
            type: 'text';
            text: string;
        }[];
    }>;
    status(): OrganRuntimeStatus[];
    /**
     * 跑一遍运行时补丁链（v0.9.11）。
     *
     * 她发现核心 Bug 时走这个出口，而不是改 src/。形状刻意很窄：
     * 只能改传入的实参 / 改回传的结果 / 否决这次调用——**没有**发起调用的能力。
     * 少了"再调一次工具"这个口子，补丁器官就不可能把自己变成一个新的核心。
     *
     * 四条纪律：
     *   1. **目标必须在可拦截前缀内**（极限安全锁）：`llm/stream` / `shell` /
     *      任何非 digital_life_* / organ_* 的名字在这里直接原样返回，连匹配都不做。
     *      这道闸放在**最前面**——就算装载校验被绕过（比如某天有人手改了白名单），
     *      底层工具也绝无可能被她的 hook 碰到；
     *   2. 必须声明 `patch:runtime` 能力且在 manifest.patches 里登记过 (target, phase)；
     *   3. 链条上限 8 个，防止"每个器官都拦一层"把一次调用变成一场接力；
     *   4. 任何一个补丁抛错都被吃掉并留痕——补丁是锦上添花，不能成为新的故障源。
     */
    runPatch(tool: string, phase: 'before' | 'after', input: {
        args?: Record<string, unknown>;
        result?: OrganToolResult;
    }): Promise<PatchOutcome>;
    /** 当前在线的补丁声明（面板与排查用）：一眼看清"谁拦了什么"。 */
    listPatches(): Array<{
        organ: string;
        target: string;
        phase: 'before' | 'after';
    }>;
    /**
     * 当前注册到工具表里的器官工具名（可按器官过滤）。
     * 给 WebUI 与 write_new_organ 的回执用：告诉作者"你的器官到底暴露了什么"。
     */
    toolNames(organ?: string): string[];
    /**
     * 某个器官**装载时封存的那份 manifest**（v1.0.3）。
     *
     * 只读、深冻结、与器官手里那份无关——审批策略要读它的 `capabilities` 与
     * `net.allow` 来判断"该不该放行"。刻意不返回运行时那个活对象：
     * 判定必须与能力闸门读同一份东西，否则两处结论会分叉。
     *
     * 找不到（没装载 / 名字不合法）时返回 null：调用方据此保守处理。
     */
    manifestOf(organ: string): Readonly<OrganManifest> | null;
    telemetry(limit?: number): OrganTelemetryEvent[];
    /** 依赖拓扑排序：无依赖者先装；环依赖降级为声明顺序并记录错误。 */
    private topoSort;
    private makeFailed;
    private disposeRuntime;
    /**
     * 顿悟结算：问核心"这个器官解开了什么"，把答案只写进遥测。
     *
     * 宿主在这里必须**无状态**：不闭合缺口、不改激素。那两件事由核心去做，
     * 否则 C1（器官永不直接写生理状态）就在宿主里被撕开一个口子。
     */
    private settleEpiphany;
    /**
     * 能力白名单：没声明就用不了。这是 default-deny 的唯一实现点。
     *
     * v1.0.2：判定读的是**装载时的授予快照**（`runtime.granted`），不是
     * `manifest.capabilities` 这个活对象。原因就是这个漏洞本身——
     * 器官在 onLoad 里 `ctx.manifest.capabilities.push('llm')` 之后，
     * "声明"变了而"授予"没变；读快照意味着那次 push 什么也换不来。
     */
    private require;
    /**
     * 能量会计。
     * shadow：只记账（receipt 里 tier='shadow'，debited=0），用于迁移期校准成本。
     * additive：真的走 core.debitEnergy，核心负责 clamp 与 denied。
     */
    private charge;
    private buildContext;
    private record;
}
/**
 * 一份"值全是字符串"的扁平对象：它更像 header，而不是请求体。
 *
 * 判断依据刻意这么土：`ctx.net.post(url, headers, body)` 这种三参写法要能自动分辨
 * 第二个参数到底是什么。而一个 JSON body 里出现数组、嵌套对象、数字或布尔的概率极高，
 * 扁平且全字符串的组合基本只可能是 header。真有"全字符串 body"就把 headers 显式写出来。
 */
export declare function isHeaderMap(value: object): boolean;
