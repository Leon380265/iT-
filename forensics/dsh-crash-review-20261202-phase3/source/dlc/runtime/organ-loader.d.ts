/**
 * 自举通道 · 器官加载器（bootstrapping loader）
 * ============================================================================
 * 让数字生命**自己写器官**：把 `<self-made>/*.ts` 编译成可执行的 JS，装进隔离区。
 *
 * ── v1.0.2 安全修复：这里曾经是一个 RCE ──────────────────────────────
 * 旧实现把编译产物写进 `.compiled/*.mjs`，然后 `await import()` 它。
 * `import()` 是**主进程**里的模块求值：器官代码与核心共享同一个 process、
 * 同一个 fs、同一个 require 缓存。只要绕过关键词扫描（而关键词扫描本就不是
 * 沙箱），一段陌生代码就能拿到整台机器。
 *
 * 现在的分工：
 *   1. 这里只负责**读、扫、编译**——不执行任何陌生代码；
 *   2. 执行交给 `src/organ-sandbox.ts`：每个器官一个 worker_threads 隔离区，
 *      隔离区里模块解析被 deny（`import('node:fs')` 直接死路）、
 *      `process` / `eval` / `fetch` 被删掉；
 *   3. 宿主与器官之间只剩 IPC：同步的走 Atomics，异步的走消息，
 *      每一次调用都落回 OrganHost 建的真 ctx —— default-deny 一行没被绕过。
 *
 * 保留关键词扫描（FORBIDDEN）的意义变了：它不再是防线，而是**早失败**——
 * 让作者在"写的时候"就知道此路不通，而不是等运行到那一行才被隔离区弹回来。
 * 真正的边界在隔离区，不在这张正则表上。
 */
import type { SandboxLimits } from './organ-rpc.js';
import { type CompilerEngine } from './organ-compiler.js';
import type { LifeOrgan, OrganCapability } from './life-organ.js';
/** 单个器官源文件的体积上限：够写几千行，但挡住"把整个项目塞进来"。 */
export declare const MAX_ORGAN_BYTES: number;
/**
 * 器官名的**唯一**合法形状（v1.0.2）。
 *
 * 为什么必须这么严：器官名会被拿去拼文件路径（`organs/<name>.json`）与
 * 工具命名空间（`organ_<name>_<tool>`）。当 `name` 是 `../state` 时，
 * `join(organDir, name + '.json')` 会落到 `<stateDir>/state.json`——
 * 那是整条生命的核心存档。一个器官名就能覆盖它（或读它）。
 *
 * 规则：只允许 `[a-zA-Z0-9_-]`。点、斜杠、反斜杠、冒号、空格、Unicode 一律拒绝。
 * 点被禁掉不只是为了 `..`：Windows 上 `name.json.` 这种尾巴也会被文件系统吃掉。
 */
export declare const ORGAN_NAME_PATTERN: RegExp;
/** 器官名的长度上限：工具名上限 64，`organ_` + `_` 还要各占一格，留足余量。 */
export declare const MAX_ORGAN_NAME_LENGTH = 48;
/** 器官名是否合法（形状 + 长度）。 */
export declare function isValidOrganName(name: unknown): boolean;
/** 路径越界。装载器与核心都用它把"名字拼路径"这件事拦在写盘之前。 */
export declare class OrganPathError extends Error {
    constructor(message: string);
}
/** child 是否真的在 parent 里面（含 parent 本身？不含——那不是一个文件）。 */
export declare function isPathInside(parent: string, child: string): boolean;
/**
 * 把器官名拼成 `<dir>/<name><ext>` 的**绝对路径**，并证明它没越界。
 *
 * 两道锁，缺一不可：
 *   1. 名字形状（`ORGAN_NAME_PATTERN`）——`../state` 连第一关都过不去；
 *   2. `resolve` 之后的绝对路径必须落在 `dir` 之内——这一关防的是
 *      "名称校验被放宽了"或"调用方传了别的东西"这类将来才会犯的错。
 *      只查名字不查路径，等于把安全性寄托在一条正则上；只查路径不查名字，
 *      等于允许 `..` 走到解析器那一层再被弹回来（中间任何一次误用都是洞）。
 */
export declare function resolveOrganFilePath(dir: string, name: string, ext?: string): string;
/** 不抛版本：拿不到安全路径时返回 null，调用方自己决定是跳过还是报错。 */
export declare function tryResolveOrganFilePath(dir: string, name: string, ext?: string): string | null;
/**
 * self-made 器官允许声明哪些能力。
 *
 * 2026-10-28：`net:http` / `net:webhook` 进来了。
 * 放开网络是件大事，为什么同意：
 *   - 源码里写 `fetch(` 依旧被拒（FORBIDDEN），它拿到的只有 `ctx.net`；
 *   - `ctx.net` 每次都走 checkNetRequest：能力 + 器官自白 allow + 宿主 allow，**三者求交集**；
 *   - 宿主那把锁（插件配置 organNet）默认 `enabled: false, allow: []`——
 *     她可以在自己的 manifest 里写满全世界，只要这边没开，一个字节也发不出去。
 * 也就是说：**她能声明，不代表她能出去。** `llm` 依旧不给：那会让自写器官自开模型账。
 */
export declare const SELF_MADE_CAPABILITIES: readonly OrganCapability[];
/**
 * 被拒时附加的"那该怎么做"提示。
 *
 * 只写"不许用 process"的报错是**半个报错**：作者知道此路不通，却不知道正路在哪，
 * 于是会反复试探（鱼小水写 system_sensor 时正是这么撞墙的）。
 * 每一条拒绝都要顺手指出对应的 ABI 出口。
 */
export declare const REJECTION_HINT: string;
/**
 * 隔离区装载失败时附加的说明。
 *
 * 与 REJECTION_HINT 同一个道理：只报"失败"是半个错误。器官作者需要知道
 * 失败发生在**隔离区**而不是自己的类型标注上，也需要知道为什么这条路
 * 和以前不一样了（以前那种写法现在是 RCE）。
 */
export declare const SANDBOX_HINT: string;
export interface LoadOptions {
    /** 允许声明的能力白名单，默认 SELF_MADE_CAPABILITIES。 */
    allowedCapabilities?: readonly OrganCapability[];
    /**
     * 【已废弃，v1.0.2】编译产物目录。
     *
     * 以前编译结果要写进 `.compiled/*.mjs` 才能 `import()`；现在执行在隔离区里，
     * 源码走 workerData（字符串）进去，**不落盘**。留这个字段只是为了不打断
     * 老调用方与老测试的签名，传了也不会写任何文件。
     */
    outDir?: string;
    /** 隔离区限额（超时 / 内存 / 同步通道大小 / 提示词快照间隔）。 */
    sandbox?: Partial<SandboxLimits>;
    /**
     * 指定编译引擎；默认 auto（按 esbuild-wasm → esbuild → typescript → node-strip 依次尝试）。
     *
     * 之所以要能钉死：不同机器上"最快"的答案不一样，而每次 auto 都要先试
     * 一遍链，冷启动会慢几十毫秒。跑明白了就把它写死在配置里。
     */
    compiler?: CompilerEngine | 'auto';
}
export interface OrganLoadResult {
    ok: boolean;
    /** 器官名（能从源码里解析出来时才有）。 */
    name: string | null;
    file: string;
    organ: LifeOrgan<unknown> | null;
    /** 硬失败原因；非空即 ok=false。 */
    errors: string[];
    /** 不阻断的问题（例如自动剥离了 import）。 */
    warnings: string[];
    /** 编译这份源码实际用到的引擎（成功后才有）。 */
    engine?: CompilerEngine;
    /** 是否在隔离区里执行（v1.0.2 起恒为 true；留着给面板与测试断言用）。 */
    sandboxed?: boolean;
}
/** 扫目录，返回所有 .ts 源文件（忽略 .compiled 与被下划线开头的模板）。 */
export declare function listOrganSources(dir: string): string[];
/** 关键词扫描：返回命中的违规项（空数组 = 通过）。 */
export declare function scanSource(source: string): string[];
/**
 * 把 TypeScript 源码编译成 JavaScript（v0.9.11：改走内置编译器）。
 *
 * 以前这里自己 try 两个方案（typescript 包 → Node 内置 strip），能用就用。
 * 现在统一交给 `src/organ-compiler.ts` 的策略链：
 *   esbuild-wasm → esbuild → typescript → node-strip
 * 好处是：能在错误的机器上给出**明确且指向下一步**的报错，
 * 结果按内容哈希缓存（watch 一次保存连发好几个事件，不再重复编译），
 * 并且宿主不再依赖任何外部Node build 步骤——把 .ts 丢进来就能跑。
 *
 * 保留这个函数是为了兼容老调用；新代码请用 compileOrganSource，它能告诉你用的哪个引擎。
 */
export declare function stripTypes(source: string, fileName: string): Promise<string>;
/**
 * 去掉用户代码里的 import 语句。
 *
 * 自写器官**不允许 import 任何东西**（ABI 由我们注入）。保留一句 `import` 只会导致
 * 模块解析失败，报错还很难懂，所以这里直接剥掉并给一条 warning。
 *
 * 两个模式都刻意"贴着语法"写：多行 import 只允许花括号里没有 `}` 的内容，
 * 单行 import 不许跨行——否则 `[\s\S]*?` 会把后面的代码整段吞掉。
 */
export declare function stripImports(code: string): {
    code: string;
    stripped: number;
};
/**
 * 生成可导入的模块源码：注入 ABI → 用户代码。
 *
 * 【v1.0.2 起不再用于装载】真正装载的拼接在 `src/organ-worker.ts` 里（隔离区
 * 自己拼 data: URL）。保留这个导出只是为了不打断外部调用方，别在新代码里用它。
 */
export declare function buildModuleSource(userCode: string): string;
/** 从模块命名空间里取出器官实例（支持 default / organ / createOrgan 三种写法）。 */
export declare function pickOrgan(mod: Record<string, unknown>): LifeOrgan<unknown> | null;
/** 校验 manifest 的形状与能力白名单。返回错误列表（空 = 通过）。 */
export declare function validateManifest(organ: LifeOrgan<unknown>, allowed: readonly OrganCapability[]): string[];
/**
 * 运行时补丁声明的校验（极限安全锁 · 装载层，v0.9.11）。
 *
 * 与网络策略同一套哲学：**声明写得像不像样子在这里判**，
 * 真正的行为判定在运行时（organ-host.runPatch 对非白名单前缀直接原样返回）。
 * 两层缺一不可：只留装载校验，绕过 loader 的器官（核心内置器官）就没人管；
 * 只留运行时闸，她要试错好几次才知道自己的目标越界了。
 *
 * 规则：
 *   1. 写了 manifest.patches 就必须声明 `patch:runtime` 能力——
 *      没有能力登记的目标清单是"悄悄挂钩"，与"拦截器必须可审查"相悖；
 *   2. 每条声明的 target 必须以 `digital_life_` / `organ_` 开头（可尾缀 `*`）——
 *      `llm/stream`、`shell`、`bash` 一律拒装，`*` 单独写也拒；
 *   3. phase 只能是 before / after。
 */
export declare function validatePatchPolicy(manifest: Record<string, unknown>): string[];
/**
 * 网络策略的形状校验（不给海关代理：形状不对就不给装）。
 *
 * 判定行为本身在 `checkNetRequest` 里（运行时每一次请求都要走），
 * 这里只负责"声明写得像不像样子"——早失败总比到发请求那一步才知道强。
 */
export declare function validateNetworkPolicy(manifest: Record<string, unknown>): string[];
/**
 * 顿悟的自证声明：认不出的条目不给错误，只给**警告**。
 *
 * 理由：拼错一个概念 id 不该让器官装不上——那等于让一个错别字挡住整个器官。
 * 但要让她知道这条声明是空的，否则她会以为自己写好了，却永远等不到那次顿悟。
 */
export declare function validateSolvedConcepts(organ: LifeOrgan<unknown>): string[];
export interface LoadSourceOptions extends LoadOptions {
    /** 源文件名：只影响报错与隔离区里的栈帧，不参与任何路径拼接。 */
    filename?: string;
}
/**
 * 装载一个器官源**文件**。**永远不抛错**：失败信息都在 errors 里。
 */
export declare function loadOrganFile(file: string, options?: LoadOptions): Promise<OrganLoadResult>;
/**
 * 装载一段**还没落盘**的器官源码（v1.0.3）。
 *
 * 为什么需要它：细粒度审批要在"批准之前"就知道这个器官到底要什么能力。
 * 而从源码里正则抠 `manifest` 是个坏主意——两段 manifest、注释里的假 manifest、
 * 字符串里的假 capabilities，都能让"审的"和"跑的"不是同一份（解析器差异攻击）。
 * 所以预检干脆**真的装一次**：反正隔离区里装是安全的，装完读到的就是真那份。
 *
 * 预检完调用方必须 `dispose()`，别把探针留在后台。
 */
export declare function loadOrganSource(source: string, options?: LoadSourceOptions & {
    file?: string;
}): Promise<OrganLoadResult>;
/** 扫整个目录并逐个装载。单个文件失败不影响其它文件。 */
export declare function loadSelfMadeDir(dir: string, options?: LoadOptions): Promise<OrganLoadResult[]>;
