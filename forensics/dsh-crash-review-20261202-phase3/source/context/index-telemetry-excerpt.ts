// DLC index.ts telemetry excerpt
// Source: D:\iT\digital-life-core\index.ts
// Full file SHA256 must be recorded in the manifest.
// This file is a read-only excerpt for review; it is NOT production code.
// Line numbers refer to the original file at the time of extraction.

// L4378
  /**
// L4379
   * 把器官遥测写成 `organs/<name>.json`。
// L4380
   *
// L4381
   * 这是 WebUI 器官树的数据源：桥只读文件，不跟运行时握手，
// L4382
   * 所以器官的装载、调用数、能耗账必须定期落地。
// L4383
   */
// L4384
  function flushOrganTelemetry(): void {
// L4385
    try {
// L4386
      const statuses = organHost.status()
// L4387
      mkdirSync(organDir, { recursive: true })
// L4388
      pruneStaleOrganFiles(new Set(statuses.map((status) => status.name)))
// L4389
      const events = organHost.telemetry(500)
// L4390
      for (const status of statuses) {
// L4391
        // 同一个名字既要能拼出安全路径，也要能拼出工具前缀——两处同源，见组织者。
// L4392
        const file = tryResolveOrganFilePath(organDir, status.name, '.json')
// L4393
        if (!file) {
// L4394
          console.warn(`${YELLOW}[life-os] 跳过遥测落盘：器官名「${status.name}」不合法${RESET}`)
// L4395
          continue
// L4396
        }
// L4397
        writeJsonAtomic(file, {
// L4398
          name: status.name,
// L4399
          version: status.version,
// L4400
          kind: status.kind,
// L4401
          status: status.status,
// L4402
          calls: status.calls,
// L4403
          energySpent: status.energySpent,
// L4404
          chargeMode: status.chargeMode,
// L4405
          capabilities: status.capabilities,
// L4406
          // 这个器官到底挂了哪些工具：WebUI 的器官树上直接能看到，不用去猜命名规则。
// L4407
          tools: organHost.toolNames(status.name),
// L4408
          lastCallAt: status.lastCallAt,
// L4409
          lastError: status.lastError ?? null,
// L4410
          recent: events.filter((event) => event.organ === status.name).slice(-20),
// L4411
          updatedAt: new Date().toISOString(),
// L4412
        })
// L4413
      }
// L4414
    } catch (error) {
// L4415
      console.warn(`${YELLOW}[life-os] 遥测落盘失败：${String(error)}${RESET}`)
// L4416
    }
// L4417
  }
// L4418
// L4419
  /** 节流：工具调用可能连着来，但遥测不需要跟着抖。 */
// L4420
  function scheduleTelemetryFlush(): void {
// L4421
    if (telemetryTimer) return
// L4422
    telemetryTimer = setTimeout(() => {
// L4423
      telemetryTimer = null
// L4424
      flushOrganTelemetry()
// L4425
    }, 800)
// L4426
    telemetryTimer.unref?.()
// L4427
  }
