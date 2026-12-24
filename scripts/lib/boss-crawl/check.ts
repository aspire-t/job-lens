// vagent-bridge 一键自检：解析 vbcli status 文本、组装结构化诊断报告。
// 纯函数，便于单元测试；实际 vbcli 调用由 CLI 层注入。

export type VbcliStatusInfo = {
  daemonRunning: boolean
  extensionConnected: boolean
  extensionReady: boolean
  domain: string | null
  contextId: string | null
}

export type CheckItemName = 'vbcli' | 'daemon' | 'extension' | 'boss_login'

export type CheckItem = {
  name: CheckItemName
  ok: boolean
  detail: string
}

export type CheckReport = {
  ok: boolean
  items: CheckItem[]
  cardCount?: number
}

const DAEMON_RUNNING_PATTERN =
  /daemon\s+\S+\s+at\s+127\.0\.0\.1:\d+|daemon already running|daemon started/i

// status 表格行示例：
//   yvr9n2pc  ::1  vagent-bridge  yes  no  yes  user
// 列顺序：contextId remoteIp clientName connected enc ready domain
const CONTEXT_ROW_PATTERN =
  /^\s*([a-z0-9]{6,})\s+(\S+)\s+(vagent-bridge\S*)\s+(yes|no)\s+(yes|no)\s+(yes|no)\s*(\S+)?/i

export function parseVbcliStatus(raw: string): VbcliStatusInfo {
  const info: VbcliStatusInfo = {
    daemonRunning: DAEMON_RUNNING_PATTERN.test(raw),
    extensionConnected: false,
    extensionReady: false,
    domain: null,
    contextId: null
  }
  const trimmed = raw.trim()
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>
      const data = (parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed) as Record<string, unknown>
      const contexts = Array.isArray(data.contexts) ? data.contexts : []
      const readyContext = contexts.find((item) => {
        if (!item || typeof item !== 'object') return false
        const record = item as Record<string, unknown>
        return record.ready === true || record.connected === true
      }) as Record<string, unknown> | undefined
      if (parsed.ok === true || parsed.daemonRunning === true || data.ready === true || readyContext) {
        info.daemonRunning = true
      }
      if (data.ready === true || data.extensionConnected === true || readyContext) {
        info.extensionConnected = true
        info.extensionReady = true
        if (readyContext) {
          info.contextId = typeof readyContext.contextId === 'string' ? readyContext.contextId : null
          info.domain = typeof readyContext.domain === 'string' ? readyContext.domain : null
        }
      }
      return info
    } catch {
      // 非法 JSON 时回退到文本解析
    }
  }
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(CONTEXT_ROW_PATTERN)
    if (!match) continue
    const connected = match[4] === 'yes'
    const ready = match[6] === 'yes'
    if (connected && ready) {
      info.extensionConnected = true
      info.extensionReady = true
      info.contextId = match[1]
      info.domain = match[7] ?? null
    }
  }
  return info
}

export function buildCheckReport(input: {
  status: VbcliStatusInfo
  vbcliError?: string | null
  loginSignal?: { kind: string; reason: string | null } | null
  cardCount?: number
}): CheckReport {
  const items: CheckItem[] = [
    {
      name: 'vbcli',
      ok: !input.vbcliError,
      detail: input.vbcliError
        ? `vbcli 不可用：${input.vbcliError}`
        : 'vbcli 命令可执行'
    },
    {
      name: 'daemon',
      ok: input.status.daemonRunning,
      detail: input.status.daemonRunning
        ? 'daemon 已运行'
        : 'daemon 未运行（可自动启动，但需扩展在线）'
    },
    {
      name: 'extension',
      ok: input.status.extensionConnected && input.status.extensionReady,
      detail:
        input.status.extensionConnected && input.status.extensionReady
          ? `vagent-bridge 扩展已连接（domain=${input.status.domain ?? 'unknown'}）`
          : '未检测到 connected+ready 的 vagent-bridge 扩展，请在真实 Chrome 启用扩展'
    }
  ]

  if (input.loginSignal) {
    const kind = input.loginSignal.kind
    const loginOk = kind === 'ok' || kind === 'changed' || kind === 'empty'
    const detail =
      kind === 'empty'
        ? 'BOSS 已登录，但当前关键词/城市无匹配结果'
        : loginOk
          ? `BOSS 已登录，当前可见岗位卡片 ${input.cardCount ?? 0} 条`
          : kind === 'login'
            ? 'BOSS 未登录，请先在真实 Chrome 登录'
            : kind === 'risk'
              ? '检测到安全验证/风控，请手动处理后重试（不要绕过平台风控）'
              : '未能识别 BOSS 页面状态'
    items.push({ name: 'boss_login', ok: loginOk, detail })
  }

  return {
    ok: items.every((item) => item.ok),
    items,
    ...(input.cardCount !== undefined ? { cardCount: input.cardCount } : {})
  }
}
