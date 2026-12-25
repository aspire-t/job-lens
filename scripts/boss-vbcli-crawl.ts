import { execFileSync } from 'child_process'
import { parseFreshness } from '../src/lib/freshness'
import { importBatch, login, type BossBatchItem, type BossBatchResponse } from './lib/boss-crawl/api'
import {
  EXTRACT_JS,
  SCROLL_JS,
  stopReasonForSignal,
  viewJobs,
  viewSignal,
  type CrawlStopReason,
  type VbcliRawJob
} from './lib/boss-crawl/bridge'
import { buildCheckReport, parseVbcliStatus } from './lib/boss-crawl/check'
import { resolveBossCityCode } from './lib/boss-crawl/cities'
import {
  buildDiffSnapshot,
  emptyBaseline,
  findDiffBaseline,
  markNewJobs,
  readDiffBaselineFromFile,
  saveDiffSnapshot,
  type DiffBaseline
} from './lib/boss-crawl/diff'
import { buildEnvelope } from './lib/boss-crawl/envelope'
import { jitteredDelay } from './lib/boss-crawl/pacing'
import {
  MAX_BOSS_CRAWL_LIMIT,
  buildBossSearchUrl,
  parseBossCliArgs,
  parseCompanyFilter,
  resolveEffectiveBossLimit,
  selectBossCards,
  summarizeBossRun,
  type BossCliArgs,
  type BossCliFilters
} from './lib/boss-crawl/query'
import {
  chargeDailyUsage,
  isProcessed,
  markProcessed,
  markRisk,
  remainingQuota,
  resolveCrawlState,
  saveState,
  statePath
} from './lib/boss-crawl/state'

class CliError extends Error {
  constructor(readonly code: string, message: string) {
    super(message)
  }
}

const HELP_TEXT = `用法：npm run crawl:boss:vbcli -- --keyword "前端工程师" --city "上海" --confirm true [选项]
      npm run crawl:boss:vbcli -- --check [--keyword "前端工程师" --city "上海"]

选项：
  --check                     一键自检：vbcli、daemon、扩展连接与 BOSS 登录态（只读，不采集）
  --keyword <关键词>          搜索关键词（必填）
  --city <城市|9位代码>       城市中文名或 BOSS 城市代码，默认 全国
  --company <公司名...>       本地公司过滤，支持逗号/全角逗号/顿号分隔部分匹配，不写入配额
  --title-keywords <关键词...> 标题关键词白名单，逗号/顿号分隔，大小写不敏感子串匹配；不匹配则本地过滤，不写入配额
  --scale <标签|代码>         公司规模筛选（页面 URL query）
  --stage <标签|代码>         融资阶段筛选（页面 URL query）
  --salary <标签|代码>        薪资筛选（页面 URL query）
  --experience <标签|代码>    经验筛选（页面 URL query）
  --degree <标签|代码>        学历筛选（页面 URL query）
  --industry <标签|代码>      行业筛选（页面 URL query）
  --pages <1-20>              滚动轮次，默认 8
  --limit <1-300>             单次采集上限，默认 300（超过 300 会被拒绝）
  --throttle <1000-30000>     节流毫秒，默认 3000（带抖动且不低于 1s）
  --daily-limit <1-300>       每日配额，默认 300（超过 300 会被拒绝）
  --state-dir <目录>          断点目录，默认 ./.boss-crawl
  --resume true               断点续跑
  --diff-base <文件>          指定对比基准 JSON（默认自动取同条件最近历史快照）
  --api <地址> --email <邮箱> --invite <邀请码> --vbcli <命令>
  --confirm true              必填，确认由你主动触发采集
  --help                      显示本帮助

筛选仅通过 https://www.zhipin.com/web/geek/jobs 页面 URL query 传递，不调用隐藏 API；遇到安全验证会立即停止并保留冷却。`

function emit(payload: unknown) {
  process.stdout.write(`${JSON.stringify(payload)}\n`)
}

function log(message: string) {
  process.stderr.write(`[boss-vbcli-crawl] ${message}\n`)
}

const DEFAULT_HINTS = {
  next_actions: ['查看岗位工作台确认导入结果'],
  operator_actions: ['请遵守 BOSS 直聘服务协议，遇到安全验证请手动处理']
}

type VbcliResult = { ok?: boolean; data?: unknown; error?: string; errorCode?: string }

function vbcli(bin: string, args: string[], stdin?: string): VbcliResult {
  try {
    const raw = execFileSync(bin, args, {
      input: stdin,
      encoding: 'utf8',
      timeout: 90000,
      env: { ...process.env, PATH: `${process.env.HOME}/.local/bin:${process.env.PATH ?? ''}` }
    })
    const start = raw.indexOf('{')
    if (start < 0) return { ok: true, data: raw.trim() }
    return JSON.parse(raw.slice(start)) as VbcliResult
  } catch (error) {
    const e = error as { stdout?: string; stderr?: string; status?: number }
    const raw = `${e.stdout ?? ''}\n${e.stderr ?? ''}`
    const start = raw.indexOf('{')
    if (start >= 0) {
      try {
        return JSON.parse(raw.slice(start)) as VbcliResult
      } catch {
        // fall through
      }
    }
    return { ok: false, errorCode: 'CLI_FAILED', error: `vbcli ${args[0]} 执行失败` }
  }
}

function openSession(bin: string, url: string) {
  const status = vbcli(bin, ['status'])
  if (!status.ok || status.data === undefined) {
    vbcli(bin, ['daemon', '--workspace', 'user'])
  }
  const opened = vbcli(bin, ['tab-new', url])
  if (!opened.ok || !opened.data) {
    throw new CliError('SESSION_FAILED', opened.error ?? '无法打开 BOSS 标签页，请确认 vagent-bridge 扩展已连接')
  }
}

function ensureSession(bin: string, url: string) {
  openSession(bin, url)
}

async function callExec(bin: string, code: string, rebindUrl?: string): Promise<Record<string, unknown>> {
  const result = vbcli(bin, ['exec', '--stdin'], code)
  if (!result.ok) {
    if ((result.errorCode === 'workspace_not_bound' || result.errorCode === 'CLI_FAILED') && rebindUrl) {
      log('浏览器会话已释放，重新打开搜索页并继续')
      openSession(bin, rebindUrl)
      await waitJittered(2000)
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const retry = vbcli(bin, ['exec', '--stdin'], code)
        if (retry.ok) {
          const raw = typeof retry.data === 'string' ? retry.data : JSON.stringify(retry.data)
          return JSON.parse(raw) as Record<string, unknown>
        }
        if (attempt === 0) {
          log('扩展响应超时，等待后重试一次')
          openSession(bin, rebindUrl)
          await waitJittered(2000)
        }
      }
      throw new CliError('SESSION_EXPIRED', '重新连接浏览器会话失败，请手动确认')
    }
    if (result.errorCode === 'workspace_not_bound') {
      throw new CliError('SESSION_EXPIRED', '浏览器会话已释放，请重新执行本命令')
    }
    throw new Error(result.error ?? '页面脚本执行失败')
  }
  const raw = typeof result.data === 'string' ? result.data : JSON.stringify(result.data)
  return JSON.parse(raw) as Record<string, unknown>
}

function searchUrl(
  keyword: string,
  cityCode: string,
  page: number,
  filters: BossCliFilters
) {
  return buildBossSearchUrl({ keyword, cityCode, page, filters })
}

function throttle(ms: number) {
  return new Promise<void>((done) => setTimeout(done, ms))
}

function waitJittered(ms: number) {
  return throttle(Math.max(1000, jitteredDelay(ms)))
}

function runCheck(args: BossCliArgs) {
  const statusResult = vbcli(args.vbcli, ['status'])
  const statusText = (data: unknown) =>
    typeof data === 'string' ? data : data && typeof data === 'object' ? JSON.stringify(data) : ''
  let statusRaw = statusResult.ok ? statusText(statusResult.data) : (statusResult.error ?? '')
  let status = parseVbcliStatus(statusRaw)
  const vbcliError = statusResult.ok ? null : (statusResult.error ?? 'vbcli 执行失败')

  if (!status.daemonRunning && !vbcliError) {
    vbcli(args.vbcli, ['daemon', '--workspace', 'user'])
    const retried = vbcli(args.vbcli, ['status'])
    statusRaw = retried.ok ? statusText(retried.data) : ''
    status = parseVbcliStatus(statusRaw)
  }

  let loginSignal: { kind: string; reason: string | null } | null = null
  let cardCount: number | undefined
  if (status.extensionConnected && status.extensionReady) {
    const cityCode = resolveBossCityCode(args.city)
    const keyword = args.keyword || '前端工程师'
    const url = searchUrl(keyword, cityCode, 1, {})
    const opened = vbcli(args.vbcli, ['tab-new', url])
    if (opened.ok) {
      const view = vbcli(args.vbcli, ['exec', '--stdin'], EXTRACT_JS)
      if (view.ok) {
        const raw = typeof view.data === 'string' ? view.data : JSON.stringify(view.data)
        const parsed = JSON.parse(raw) as Record<string, unknown>
        const signal = viewSignal(parsed)
        loginSignal = { kind: signal.kind, reason: signal.reason }
        cardCount = viewJobs(parsed).length
      }
    }
  }

  const report = buildCheckReport({ status, vbcliError, loginSignal, cardCount })
  emit(buildEnvelope({
    ok: report.ok,
    command: 'crawl:boss:check',
    driver: 'vagent-bridge',
    data: {
      keyword: args.keyword || '前端工程师',
      city: args.city,
      checks: report.items,
      ...(cardCount !== undefined ? { cardCount } : {})
    },
    error: report.ok ? null : { code: 'CHECK_FAILED', message: '环境自检未全部通过，请按 checks 逐项处理' },
    hints: report.ok
      ? { next_actions: ['可运行 npm run crawl:boss:vbcli -- --keyword "前端工程师" --confirm true 开始采集'], operator_actions: ['请遵守 BOSS 直聘服务协议'] }
      : { next_actions: ['逐项修复 checks 中标为 false 的项目'], operator_actions: ['请确认真实 Chrome 已登录 BOSS 直聘且 vagent-bridge 扩展已连接，不要绕过平台风控'] }
  }))
  if (!report.ok) process.exitCode = 1
}

async function main() {
  let args: BossCliArgs
  try {
    args = parseBossCliArgs(process.argv.slice(2))
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('INVALID_FILTER:')) {
      throw new CliError('INVALID_FILTER', error.message)
    }
    if (error instanceof Error && error.message.startsWith('LIMIT_EXCEEDED:')) {
      const [, key, raw] = error.message.split(':')
      throw new CliError(
        'LIMIT_EXCEEDED',
        `--${key} 超过上限 ${MAX_BOSS_CRAWL_LIMIT}（收到 ${raw}）；单次采集与每日配额均不得超过 ${MAX_BOSS_CRAWL_LIMIT}`
      )
    }
    throw error
  }
  if (args.help) {
    process.stdout.write(`${HELP_TEXT}\n`)
    return
  }
  if (args.check) {
    runCheck(args)
    return
  }
  if (!args.keyword) throw new CliError('MISSING_KEYWORD', '请提供 --keyword')
  if (args.confirm !== 'true') throw new CliError('CONFIRM_REQUIRED', '请追加 --confirm true 确认由你主动触发采集')

  const cityCode = resolveBossCityCode(args.city)
  const company = args.company ?? ''
  const companyFilters = parseCompanyFilter(company)
  const filters = args.filters
  const dailyLimit = Math.min(args.dailyLimit, MAX_BOSS_CRAWL_LIMIT)
  const stateFile = statePath(args.stateDir, args.keyword, args.city)
  const { state, cooldownMs } = resolveCrawlState({
    stateFile,
    keyword: args.keyword,
    city: args.city,
    limit: args.limit,
    dailyLimit,
    resume: args.resume
  })
  if (cooldownMs > 0) {
    throw new CliError('COOLDOWN_ACTIVE', `风控冷却中，请约 ${Math.ceil(cooldownMs / 60000)} 分钟后再试（不要尝试绕过平台风控）`)
  }
  const quota = remainingQuota(state, dailyLimit)
  if (quota <= 0) throw new CliError('DAILY_QUOTA_REACHED', '今日采集配额已用完')
  const effectiveLimit = resolveEffectiveBossLimit(args.limit, quota)
  saveState(stateFile, state)

  let baseline: DiffBaseline
  try {
    baseline = args.diffBase
      ? readDiffBaselineFromFile(args.diffBase)
      : findDiffBaseline({
          stateDir: args.stateDir,
          keyword: args.keyword,
          city: args.city,
          company,
          filters: filters as Record<string, unknown>
        })
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('DIFF_BASE_NOT_FOUND:')) {
      throw new CliError('DIFF_BASE_NOT_FOUND', `对比基准文件不存在：${args.diffBase}`)
    }
    throw error
  }
  if (args.diffBase && baseline.keys.size === 0) {
    throw new CliError('DIFF_BASE_EMPTY', `对比基准文件中没有岗位链接：${args.diffBase}`)
  }

  const collected: BossBatchItem[] = []
  const collectedKeys: string[] = []
  let cookie = ''
  let filteredOut = 0
  let skippedExisting = 0

  const searchPage = searchUrl(args.keyword, cityCode, 1, filters)
  log(`会话启动：关键词=${args.keyword} 城市=${args.city} 滚动轮次=${args.pages} 上限=${effectiveLimit} 筛选=${JSON.stringify(filters)} 公司过滤=${company || '无'}`)
  ensureSession(args.vbcli, searchPage)

  let stopReason: CrawlStopReason | null = null
  let prevCardCount = -1
  let stagnantRounds = 0
  for (let round = 1; round <= args.pages; round += 1) {
    if (round > 1) {
      await callExec(args.vbcli, SCROLL_JS, searchPage)
      await waitJittered(Math.max(1500, args.throttle))
    }

    let view: Record<string, unknown> = {}
    let signal = viewSignal(view)
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await waitJittered(Math.max(1000, args.throttle / 2))
      view = await callExec(args.vbcli, EXTRACT_JS, searchPage)
      signal = viewSignal(view)
      if (signal.kind === 'risk' || signal.kind === 'login' || signal.kind === 'empty') break
      const cards = viewJobs(view)
      if (signal.kind === 'ok' && cards.length > prevCardCount) break
    }

    const stop = stopReasonForSignal(signal)
    if (stop) {
      stopReason = stop
      break
    }

    const pageJobs = viewJobs(view)
    const cardCount = pageJobs.length
    if (cardCount < prevCardCount - 15) {
      log('检测到页面重新加载，重置滚动计数')
      prevCardCount = -1
      stagnantRounds = 0
    }
    const selection = selectBossCards({
      jobs: pageJobs,
      companyFilters,
      titleKeywords: args.titleKeywords,
      isProcessed: (key) => isProcessed(state, key),
      collectedKeys,
      remaining: Math.min(effectiveLimit - collected.length, remainingQuota(state, dailyLimit))
    })
    filteredOut += selection.filteredOut
    skippedExisting += selection.skippedExisting
    for (const job of selection.selected) {
      if (remainingQuota(state, dailyLimit) <= 0) break
      const freshness = parseFreshness(job.rawText ?? job.description)
      const detail = job as VbcliRawJob & Pick<BossBatchItem, 'skills' | 'benefits' | 'recruiterName' | 'recruiterTitle'>
      const item: BossBatchItem = {
        sourceUrl: job.sourceUrl,
        title: job.title || '未注明职位',
        company: job.company || '未注明公司',
        city: job.city || '未注明',
        salary: job.salary || '面议',
        experience: job.experience || '未注明',
        degree: job.degree || '未注明',
        description: job.description,
        ...freshness,
        ...(detail.skills !== undefined ? { skills: detail.skills } : {}),
        ...(detail.benefits !== undefined ? { benefits: detail.benefits } : {}),
        ...(detail.recruiterName !== undefined ? { recruiterName: detail.recruiterName } : {}),
        ...(detail.recruiterTitle !== undefined ? { recruiterTitle: detail.recruiterTitle } : {}),
        confirmed: true
      }
      chargeDailyUsage(state, 1)
      saveState(stateFile, state)
      collected.push(item)
      collectedKeys.push(job.sourceUrl)
    }
    state.pageCursor = round
    saveState(stateFile, state)
    log(`第 ${round} 轮滚动：页面 ${cardCount} 条，累计待导入 ${collected.length} 条`)
    if (collected.length >= effectiveLimit) break
    if (cardCount <= prevCardCount) stagnantRounds += 1
    else stagnantRounds = 0
    prevCardCount = cardCount
    if (stagnantRounds >= 2) {
      log('连续两轮无新增卡片，已到达列表底部')
      break
    }
  }

  if (stopReason || collected.length === 0) {
    const isRisk = stopReason?.code === 'RISK_DETECTED'
    if (isRisk && stopReason) markRisk(state, stopReason.code, stopReason.message)
    saveState(stateFile, state)
    const warnings: string[] = []
    if (!stopReason && collected.length === 0 && filteredOut > 0) {
      warnings.push(`本地公司过滤未匹配任何岗位：已本地过滤 ${filteredOut} 条，并非 BOSS 无结果；请检查 --company 参数`)
    }
    emit(buildEnvelope({
      ok: !stopReason,
      command: 'crawl:boss',
      driver: 'vagent-bridge',
      data: {
        keyword: args.keyword,
        city: args.city,
        requested: effectiveLimit,
        collected: collected.length,
        imported: 0,
        duplicate: 0,
        failed: 0,
        results: [],
        warnings,
        summary: summarizeBossRun({ imported: 0, duplicate: 0, failed: 0 }, skippedExisting, filteredOut),
        filters,
        company,
        state_file: stateFile
      },
      error: stopReason
        ? {
            code: stopReason.code,
            message: stopReason.message,
            details: isRisk
              ? { reason: stopReason.reason, cooldown_until: state.cooldownUntil, state_file: stateFile }
              : { reason: stopReason.reason, state_file: stateFile }
          }
        : null,
      hints: isRisk
        ? {
            next_actions: ['等待冷却结束后手动处理安全验证，再使用 --resume true 续跑'],
            operator_actions: ['不要尝试绕过平台风控，请在本机浏览器手动完成验证']
          }
        : DEFAULT_HINTS,
      extra: {
        pagination: { round: state.pageCursor, remaining_quota: remainingQuota(state, dailyLimit) }
      }
    }))
    if (stopReason) process.exitCode = 1
    return
  }

  const { jobs: markedJobs, summary: diffSummary } = markNewJobs(collected, baseline)
  log(`跨轮对比：基准 ${diffSummary.baselineSource ?? '无'}，新增 ${diffSummary.newCount}/${collected.length}`)

  log(`提交 ${collected.length} 条到本机导入接口（每批最多 30 条）`)
  if (!cookie) cookie = await login(args.api, args.email, args.invite)
  const allResults: NonNullable<BossBatchResponse['results']> = []
  const allWarnings: string[] = []
  for (let offset = 0; offset < collected.length; offset += 30) {
    const batch = collected.slice(offset, offset + 30)
    const batchKeys = collectedKeys.slice(offset, offset + 30)
    const imported = await importBatch(args.api, cookie, batch)
    allResults.push(...(imported.results ?? []))
    allWarnings.push(...(imported.warnings ?? []))
    const okKeys: string[] = []
    imported.results?.forEach((result, index) => {
      const key = batchKeys[index]
      if (result.status === 'error') state.failures.push({ key, reason: result.error ?? '导入失败' })
      else okKeys.push(key)
    })
    markProcessed(state, okKeys)
    saveState(stateFile, state)
    if (offset + 30 < collected.length) await waitJittered(1000)
  }

  const counts = {
    imported: allResults.filter((item) => item.status === 'imported').length,
    duplicate: allResults.filter((item) => item.status === 'duplicate').length,
    failed: allResults.filter((item) => item.status === 'error').length
  }
  const resultsWithDiff = allResults.map((result, index) => ({
    ...result,
    isNew: markedJobs[index]?.isNew ?? false
  }))
  const snapshotPath = saveDiffSnapshot({
    stateDir: args.stateDir,
    keyword: args.keyword,
    city: args.city,
    company,
    filters: filters as Record<string, unknown>,
    snapshot: buildDiffSnapshot({
      keyword: args.keyword,
      city: args.city,
      company,
      filters: filters as Record<string, unknown>,
      jobs: markedJobs.map((job) => ({ sourceUrl: job.sourceUrl, isNew: job.isNew }))
    })
  })
  emit(buildEnvelope({
    ok: true,
    command: 'crawl:boss',
    driver: 'vagent-bridge',
    data: {
      keyword: args.keyword,
      city: args.city,
      requested: effectiveLimit,
      collected: collected.length,
      imported: counts.imported,
      duplicate: counts.duplicate,
      failed: counts.failed,
      results: resultsWithDiff,
      warnings: allWarnings,
      summary: summarizeBossRun(counts, skippedExisting, filteredOut),
      diff: { ...diffSummary, snapshot_file: snapshotPath },
      filters,
      company
    },
    hints: DEFAULT_HINTS,
    extra: {
      pagination: { round: state.pageCursor, remaining_quota: remainingQuota(state, dailyLimit) }
    }
  }))
}

main().catch((error: unknown) => {
  const cliError = error instanceof CliError ? error : null
  emit(buildEnvelope({
    ok: false,
    command: 'crawl:boss',
    driver: 'vagent-bridge',
    data: {},
    error: {
      code: cliError?.code ?? 'CRAWL_FAILED',
      message: error instanceof Error ? error.message : '未知错误'
    },
    hints: {
      next_actions: [],
      operator_actions: ['请确认真实 Chrome 已登录 BOSS 直聘且 vagent-bridge 扩展已连接，不要绕过平台风控']
    }
  }))
  process.exitCode = 1
})
