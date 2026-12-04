# 子进程生命周期（8777 与其他 DSH 进程）

## 1. 结论摘要

| 问题 | 结论 | 等级 |
|---|---|---|
| 8777 PID 能否确认 | **不能命令级确认**；最可能是 **33672**（创建时间比网关日志早 16 ms），但没有命令行/父 PID | 推断，中高 |
| 是否多实例 | **没有证据**；15:32/16:05/17:05 只有 33672 一个候选；当前 8777 listener 为 0 | 未知/未证实 |
| 是否残留 | 当前 0；12-02 18:05 与 launcher 一起消失 | 直接（状态）/未知（原因） |
| 是否启动失败后重复启动 | **没有启动失败日志**；只有 15:13:10.536 一次“已启动” | 未证实 |
| 是否异常退出/重启 | 没有 8777 专属退出/重启日志；33672 在 15:32/16:05/17:05 仍在，18:05 消失 | 未知 |
| 是否有崩溃前资源增长 | **没有 8777 的 Working Set/Private Bytes/Commit/Handle 数据** | UNKNOWN |
| launcher/DSH/8777 父子关系能否还原 | **不能完整还原**；只有时间相邻和“DSH 子进程”推断，没有 PPID/命令行 | 部分 |

## 2. 进程清单（已确认的 PID/时间）

| 时间（UTC+08） | PID | 名称 | 创建时间 | 证据 | 判断 |
|---|---:|---|---|---|---|
| 15:12:48 | 46448 | launcher PowerShell | 15:12:48（探针取整秒） | `launcher.log` L597；probe 153254 | launcher 主进程 |
| 15:12:52.873 | 45524 | NapCat | 未记录 | `launcher.log` L599 | launcher 子进程 |
| 15:12:57.178 | 43436 | panel cmd | 未记录 | `launcher.log` L601 | launcher 子进程 |
| 15:12:58.789 | 43432 | DeepSeek Harness | 15:12:58.789（host log） | `launcher.log` L603-604；host log L9 | DSH 父壳 |
| 15:13:10.520 | 33672 | DeepSeek Harness | 15:13:10.520 | probe 153254 | **最可能 8777 helper** |
| 15:32:54 | 32372 | DeepSeek Harness | 未记录 | probe 153254 | DSH 子进程，未知角色 |
| 15:32:54 | 34724 | DeepSeek Harness | 未记录 | probe 153254 | DSH 子进程，未知角色 |
| 15:32:54 | 38664 | DeepSeek Harness | 未记录 | probe 153254 | DSH 子进程，未知角色 |
| 15:32:54 | 46876 | DeepSeek Harness | 未记录 | probe 153254 | DSH 子进程，未知角色 |
| 15:32:54 | 48212 | DeepSeek Harness | 未记录 | probe 153254 | **最可能 desktop host；15:49 崩溃** |
| 15:53/15:56 | 46448 | launcher | — | WMI 5858；probe 160502/170502 | 仍在 |
| 16:05/17:05 | 32372,33672,34724,38664,43432,46876 | DSH | — | probe 160502/170502 | 6 个；48212 消失 |
| 18:05 | — | DSH/launcher | — | probe 180502 | 全 0；无退出日志 |

## 3. 8777 启动路径

`D:\iT\dsh-im-bridge\index.js:1279-1288`：

```js
ctx.effect(()=>{if(!isDesktop)return()=>{};void(async()=>{try{
  const open=await new Promise(done=>{const socket=connect({host:'127.0.0.1',port:8777});...});
  if(open)return;
  const here=dirname(fileURLToPath(import.meta.url));
  if(!existsSync(join(here,'local-model-server.mjs')))return;
  const child=spawn(process.execPath,[join(here,'local-model-server.mjs')],{detached:true,stdio:'ignore',cwd:here});
  child.unref();
  log('本地模型网关已启动：http://127.0.0.1:8777/v1');
}catch(error){log('本地模型网关启动失败：'+...);}})();return()=>{};});
```

关键缺陷：

1. **没有保存 PID**：`child.pid` 未写入状态/日志；无法从日志确认 33672。
2. **没有 exit/error/close 监听**：子进程异常退出不会记录，也不会重启。
3. **没有 kill/cleanup**：`ctx.effect` 的 dispose 返回 `()=>{}`，插件卸载/重载不会关闭 8777。
4. **detached + unref**：Windows 上 `detached:true` 创建新进程组；是否从 Job breakaway 未验证。若仍在 launcher Job 中，Job 关闭时会被杀；若 breakaway，则会残留。
5. **端口探测与 spawn 之间无锁**：如果两个 bridge apply 并发且 8777 尚未监听，可能重复 spawn；没有 12-02 多实例证据。

## 4. 8777 实际活动

### 4.1 启动日志

- 15:13:10.536 `bridge.log` L9306：`本地模型网关已启动：http://127.0.0.1:8777/v1`。
- 15:13:10.520 33672 创建（早 16 ms）。
- 15:13:08.818 bridge apply；15:13:10.536 网关日志；中间约 1.7 秒，符合端口探测 + spawn 的时间。
- 没有“本地模型网关启动失败”日志。

### 4.2 任务日志

`C:\Users\Administrator\AppData\Local\local-ai.log`：

- 43,921 B；mtime `2026-12-02T13:50:09+08:00`；SHA256 `C2167D15E5A2A5614A00DA531772A911BD609A56965AE1A01077E51EDD6E9BC1`；
- `C:\Users\Administrator\AppData\Local\Temp\local-ai.log`：28,967 B；mtime 13:50:10；SHA256 `F4CE050E95F43A8C6D932F73795A37F8522BF468D90E4DDF40AFBEEE6680C6A8`；
- 15:13–15:48 窗口 **0 行**；最后一次写入 13:50:09/10，早于 DSH 启动。
- 这只能说明 8777 在崩溃窗口没有写任务日志；**不能**说明它没有运行、没有内存占用。

### 4.3 进程存在

- 15:32:54、16:05:02、17:05:02：33672 均在 6/7 个 DSH PID 中；
- 18:05:02：0；
- 当前 12-04：DSH 0、local-model-server 0、8777/8787 listener 0。
- 没有 8777 的 `Working Set`/`Private Bytes`/`Commit`/`Handle` 数据。

## 5. 48212 与 desktop host

- 15:32:54 存在；16:05/17:05 消失。
- 15:49:18.027 host crash log 的 `shell pid: 43432`；崩溃的是 desktop host 子进程，不是 shell。
- 7 个 DSH PID 中，43432 是 shell；48212 是唯一在 16:05 消失的另一个 DSH PID。
- 因此 **48212 最可能是崩溃的 desktop host**；但 host log 没有记录子进程 PID，不能命令级确认。
- 16:05/17:05 仍存在 6 个 DSH：32372、33672、34724、38664、43432、46876。说明 host 子进程崩溃后，shell 和其他子进程没有立即全部退出。

## 6. launcher 退出与 8777

- `launcher.log` 第 606 行 15:48:54.879 后无日志；launcher 46448 在 15:53/15:56/17:05 仍存在；18:05 消失。
- `launcher.ps1:469` 的 DSH 退出精确清理列表 `8787/5173/6099/3000/3001` **不含 8777**。
- `launcher.ps1:478` `CloseHandle(job)` 触发 `KILL_ON_JOB_CLOSE`。
- 若 8777 在 launcher Job 内，Job 关闭会带走它；若它 breakaway，则不会。18:05 8777 与 launcher 同时消失，**可能**是 Job 关闭，但没有进程退出日志/Job 归属证据，不能确认。
- `launcher.ps1:120` 下次启动清场包含 8777；12/03 12:02 重启时若存在残留会被清掉。

## 7. 事实/推断/未知

### 事实

- 8777 启动路径为 detached spawn，无 PID/exit/error/close/kill。
- 15:13:10.520 创建 33672；15:13:10.536 记录网关启动。
- 15:32/16:05/17:05 33672 存在；18:05 0。
- `local-ai.log` 在 15:13–15:48 无行；最后写入 13:50。
- launcher 46448 在 15:53/15:56/17:05 存在；18:05 消失。
- launcher 精确清理列表不含 8777；启动清场包含 8777。

### 推断

- 33672 很可能是 8777 helper（时间差 16 ms；唯一在网关启动窗口创建的 DSH PID）。
- 48212 很可能是 desktop host（唯一在 16:05 消失的非 shell DSH PID）。
- 18:05 8777 消失可能与 launcher Job 关闭有关；但没有 Job 归属/退出日志。

### 未知

- 33672 的命令行、父 PID、环境变量。
- 48212 的命令行、父 PID、退出原因。
- 8777 是否多实例、是否在 15:47 前处理过任务、内存占用。
- launcher 46448 在 17:05–18:05 如何结束。
- 8777 是否从 Job breakaway。
- 18:05 是否有其他清理者（用户、脚本、系统）。

## 8. F 的最终回答

**F（8777 是否有参与证据）= NO（没有直接参与证据）。**

- 8777 在 15:13:10 启动，15:32/16:05/17:05 疑似 33672 存在；窗口内无任务日志。
- 没有 8777 的内存/句柄/线程数据；没有证据表明它在 15:47 前资源增长。
- 没有多实例/异常退出/重启证据；18:05 与 launcher 一起消失，原因未知。
- **不能排除**它与其他进程叠加造成系统压力，但**不能认定**它是本次崩溃主因。
