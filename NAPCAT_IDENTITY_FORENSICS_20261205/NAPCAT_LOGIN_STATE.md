# NapCat 登录状态（只读）

- 采集时间：2026-12-05 16:36:10（UTC+08:00），另于 16:39 复核仍为同一阶段
- 采集方式：`createNapCatLoginClient({ napcatDir: 'D:\iT\NapCat.52230.Shell' })` 的只读方法
- 端点：本机 NapCat WebUI（`127.0.0.1:6099`，配置中的 host 为 `::`，token 存在但未写入本报告）
- 未执行：扫码、刷新二维码、登录、退出、改配置、发送消息

## 1. `CheckLoginStatus` 原始状态（脱敏）

```json
{
  "isLogin": false,
  "isOffline": false,
  "loginPhase": "waiting_qrcode",
  "qrLoginAccepted": false,
  "coreReady": false,
  "hasLoginError": false,
  "hasQRCodeUrl": true
}
```

## 2. `GetQQLoginInfo` 结果

```json
{
  "ok": false,
  "code": "ACCOUNT_UNKNOWN",
  "message": "QQ 尚未返回已登录账号"
}
```

这不是网络错误，也不是 WebUI 认证失败；是 NapCat 明确表示当前没有可返回的已登录账号。

## 3. 解释

| 观察 | 含义 |
|---|---|
| `isLogin=false` | NapCat 没有完成 QQ 登录 |
| `loginPhase=waiting_qrcode` | 当前停在等待扫码阶段 |
| `qrLoginAccepted=false` | 还没有发生“二维码已被接受”的状态 |
| `coreReady=false` | OneBot 核心尚未进入可用状态；与 3001 无监听一致 |
| `hasLoginError=false` | 当前没有 NapCat 登录错误标志；不是“登录失败”，是“尚未登录” |
| `hasQRCodeUrl=true` | WebUI 侧存在二维码 URL；本报告不记录该 URL，避免把可被用于登录的材料写入证据包 |

## 4. 账号说明

launcher 的 NapCat 参数带有一个目标账号（报告中脱敏为 `3200****84`），但：

- 该账号是启动参数，不是登录凭证；
- `GetQQLoginInfo` 没有返回账号；
- bridge 的运行态 `selfId` 为空、`accounts` 为空；
- 因此当前不能声称“已登录账号是 3200****84”。只能表述为“启动目标账号为 3200****84，登录尚未完成”。

## 5. 与 3001 的关系

`coreReady=false`、3001 无监听、bridge 持续 `ECONNREFUSED 127.0.0.1:3001` 三者相互一致。当前不存在“OneBot 已启动但身份核验失败”的条件；OneBot 还没有进入监听阶段。

## 6. 操作边界

登录状态是易变状态，后续任何扫码、刷新二维码、登录成功或失败都会改变上述字段。本轮按任务约束停在记录状态，没有进行登录侧操作；下一轮如要验证“登录后”的链路，必须先由用户明确授权扫码/登录条件，再重新采集，不能沿用本报告的字段作为实时状态。