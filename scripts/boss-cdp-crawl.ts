import { parseFreshness } from '../src/lib/freshness'
import {
  activeApiSignal,
  buildJobDetailApiUrl,
  buildJobListApiUrl,
  enrichCapturedJob,
  extractJobDetailResponse,
  type BossDetailData
} from './lib/boss-crawl/active'
import { importBatch, login, type BossBatchItem, type BossBatchResponse } from './lib/boss-crawl/api'
import {
  EXTRACT_JS,
  stopReasonForSignal,
  viewHasMore,
  viewJobs,
  viewSignal,
  type CrawlStopReason,
  type VbcliRawJob
} from './lib/boss-crawl/bridge'
import {
  buildCdpCheckReport,
  CdpError,
  createCdpSession,
  type CdpPageSession
} from './lib/boss-crawl/cdp'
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
import { hasPuaGlyphs } from './lib/boss-crawl/font'
import { extractJobListResponse, mergeCapturedJobs, type CapturedJob } from './lib/boss-crawl/joblist'
import { assessJobQuality, couldPassJobQuality, isDefinitiveQualityRejection } from './lib/boss-crawl/quality'
import {
  hasSeenJob,
  loadSeenLedger,
  markSeenJobs,
  saveSeenLedger,
  seenLedgerPath
} from './lib/boss-crawl/seen'
import { buildScrollByJs, humanDetailDelayMs, humanPageDelayMs, jitteredDelay, planHumanScroll } from './lib/boss-crawl/pacing'
import { clearPendingCrawl, loadPendingCrawl, savePendingCrawl } from './lib/boss-crawl/pending'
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

const HELP_TEXT = `用法：npm run crawl:boss:cdp -- --keyword "前端工程师" --city "上海" --confirm true [选项]
      npm run crawl:boss:cdp -- --check [--keyword "前端工程师" --city "上海"]

选项：
  --check                     一键自检：CDP 连接与 BOSS 登录态（只读，不采集）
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
  --daily-limit <0-300>       每日配额，默认 300；设为 0 表示不限每日数量（单次仍最多 300）
  --cdp-url <地址>            Chrome 调试地址，默认 http://127.0.0.1:9222
  --state-dir <目录>          断点目录，默认 ./.boss-crawl
  --resume true               断点续跑
  --diff-base <文件>          指定对比基准 JSON（默认自动取同条件最近历史快照）
  --active-api [true|false]   主动调用列表/详情接口（默认 true；--no-active-api 关闭）
  --auto-detail [true|false]  自动打开详情页提取完整 JD（默认 true；--no-auto-detail 关闭）
  --decode-font [true|false]  动态解密 PUA 字体薪资（默认 true；--no-decode-font 关闭）
  --api <地址> --email <邮箱> --invite <邀请码> --cdp-url <地址>
  --confirm true              必填，确认由你主动触发采集
  --help                      显示本帮助

默认会在已登录 Chrome 页面上下文主动调用列表/详情接口、自动打开详情页并解码 PUA 字体薪资；只保留「最新/一周内发布」且招聘者 3 日内活跃的岗位，跨关键词全局去重。请求与详情页均串行限速，遇到 401/403/429、code 31/37、验证码或登录墙会立即停止并保留冷却，不自动重试。`

function emit(payload: unknown) {
  process.stdout.write(`${JSON.stringify(payload)}\n`)
}

function log(message: string) {
  process.stderr.write(`[boss-cdp-crawl] ${message}\n`)
}

let activeSession: CdpPageSession | null = null

const DEFAULT_HINTS = {
  next_actions: ['查看岗位工作台确认导入结果'],
  operator_actions: ['请遵守 BOSS 直聘服务协议，遇到安全验证请手动处理']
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

type EnrichStats = {
  detailApi: number
  detailPage: number
  openedDetailPages: number
  fontDecoded: number
  activePages: number
  activeJobs: number
}

async function decodeJobSalary(
  job: CapturedJob,
  session: CdpPageSession,
  args: BossCliArgs,
  stats: EnrichStats
): Promise<CapturedJob> {
  if (!args.decodeFont) return job
  const raw = job.salaryRaw || job.salary || ''
  if (!raw || !hasPuaGlyphs(raw)) return job
  const decoded = await session.decodeSalary(raw)
  if (!decoded) return { ...job, salary: '面议' }
  stats.fontDecoded += 1
  return { ...job, salary: decoded }
}

async function enrichSelectedJob(
  job: CapturedJob,
  session: CdpPageSession,
  args: BossCliArgs,
  stats: EnrichStats
): Promise<{ job: CapturedJob; stopReason: CrawlStopReason | null }> {
  let current = await decodeJobSalary(job, session, args, stats)
  let apiDetail: BossDetailData | null = null
  let pageDetail: Awaited<ReturnType<CdpPageSession['extractDetailPage']>>['detail'] = null

  if (args.activeApi) {
    const detailUrl = buildJobDetailApiUrl({ securityId: current.securityId, lid: current.lid })
    if (detailUrl) {
      await waitJittered(Math.max(1000, args.throttle / 2))
      const response = await session.fetchJson(detailUrl)
      const risk = activeApiSignal(response) ?? (await session.riskSignal())
      if (risk) return { job: current, stopReason: stopReasonForSignal(risk) }
      if (!response.error && response.status >= 200 && response.status < 300) {
        const extracted = extractJobDetailResponse(response.body)
        if (extracted.detail) {
          apiDetail = extracted.detail
          stats.detailApi += 1
        }
      }
    }
  }

  if (args.autoDetail) {
    if (stats.openedDetailPages > 0) await throttle(humanDetailDelayMs(args.throttle))
    stats.openedDetailPages += 1
    const captured = await session.extractDetailPage(current.sourceUrl)
    if (captured.signal.kind === 'risk' || captured.signal.kind === 'login') {
      return { job: current, stopReason: stopReasonForSignal(captured.signal) }
    }
    if (captured.detail) {
      pageDetail = captured.detail
      stats.detailPage += 1
    }
  }

  current = await decodeJobSalary(current, session, args, stats)
  return { job: enrichCapturedJob(current, apiDetail, pageDetail), stopReason: null }
}

function toBatchItem(job: CapturedJob): BossBatchItem {
  const parsed = parseFreshness(job.rawText ?? job.description)
  const freshness = {
    publishStatus: job.publishStatus && job.publishStatus !== 'unknown' ? job.publishStatus : parsed.publishStatus,
    postedAt: job.postedAt ?? parsed.postedAt,
    hrActiveLabel: job.hrActiveLabel ?? parsed.hrActiveLabel
  }
  return {
    sourceUrl: job.sourceUrl,
    title: job.title || '未注明职位',
    company: job.company || '未注明公司',
    city: job.city || '未注明',
    salary: job.salary && !hasPuaGlyphs(job.salary) ? job.salary : '面议',
    experience: job.experience || '未注明',
    degree: job.degree || '未注明',
    description: job.description,
    ...freshness,
    ...(job.skills !== undefined ? { skills: job.skills } : {}),
    ...(job.benefits !== undefined ? { benefits: job.benefits } : {}),
    ...(job.recruiterName !== undefined ? { recruiterName: job.recruiterName } : {}),
    ...(job.recruiterTitle !== undefined ? { recruiterTitle: job.recruiterTitle } : {}),
    confirmed: true
  }
}

async function runCheck(args: BossCliArgs) {
  let connectError: string | null = null
  let loginSignal: { kind: string; reason: string | null } | null = null
  let cardCount: number | undefined
  let session: CdpPageSession | null = null
  try {
    const connected = await createCdpSession(args.cdpUrl)
    session = connected.session
    const cityCode = resolveBossCityCode(args.city)
    const keyword = args.keyword || '前端工程师'
    await session.open(searchUrl(keyword, cityCode, 1, {}))
    for (let attempt = 0; attempt < 8; attempt += 1) {
      await throttle(attempt === 0 ? 800 : 1000)
      const view = await session.evaluate(EXTRACT_JS)
      const latchedRisk = await session.riskSignal()
      const signal = latchedRisk?.kind === 'risk' ? latchedRisk : viewSignal(view)
      loginSignal = { kind: signal.kind, reason: signal.reason }
      cardCount = viewJobs(view).length
      if (signal.kind !== 'changed') break
    }
  } catch (error) {
    connectError = error instanceof Error ? error.message : 'CDP 连接失败'
  } finally {
    await session?.close().catch(() => {})
  }

  const report = buildCdpCheckReport({ connectError, loginSignal, cardCount })
  emit(buildEnvelope({
    ok: report.ok,
    command: 'crawl:boss:cdp:check',
    driver: 'cdp',
    data: {
      keyword: args.keyword || '前端工程师',
      city: args.city,
      checks: report.items,
      ...(cardCount !== undefined ? { cardCount } : {})
    },
    error: report.ok ? null : { code: 'CHECK_FAILED', message: '环境自检未全部通过，请按 checks 逐项处理' },
    hints: report.ok
      ? { next_actions: ['可运行 npm run crawl:boss:cdp -- --keyword "前端工程师" --confirm true 开始采集'], operator_actions: ['请遵守 BOSS 直聘服务协议'] }
      : { next_actions: ['逐项修复 checks 中标为 false 的项目'], operator_actions: ['请确认本机 Chrome 已用调试端口启动并登录 BOSS 直聘，不要绕过平台风控'] }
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
    await runCheck(args)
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
  const ledgerPath = seenLedgerPath(args.stateDir)
  const seenLedger = loadSeenLedger(ledgerPath)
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

  const pending = args.resume ? loadPendingCrawl(stateFile) : null
  if (!args.resume) clearPendingCrawl(stateFile)
  const pendingEntries = pending
    ? pending.items
        .map((item, index) => ({ item, key: pending.keys[index] ?? item.sourceUrl }))
        .filter((entry) => !isProcessed(state, entry.key) && !hasSeenJob(seenLedger, entry.key))
    : []
  const collected: BossBatchItem[] = pendingEntries.map((entry) => entry.item)
  const collectedKeys: string[] = pendingEntries.map((entry) => entry.key)
  if (pending && pendingEntries.length === 0) clearPendingCrawl(stateFile)
  if (collected.length > 0) {
    log(`恢复上次中断的待导入数据：${collected.length} 条`)
  }
  let cookie = ''
  let filteredOut = 0
  let qualityFiltered = 0
  let skippedExisting = 0

  const searchPage = searchUrl(args.keyword, cityCode, 1, filters)
  log(`会话启动：关键词=${args.keyword} 城市=${args.city} 滚动轮次=${args.pages} 上限=${effectiveLimit} 筛选=${JSON.stringify(filters)} 公司过滤=${company || '无'}`)
  const connected = await createCdpSession(args.cdpUrl)
  activeSession = connected.session
  log(`已通过 CDP 连接本机 Chrome（${args.cdpUrl}）`)
  await activeSession.open(searchPage)

  let stopReason: CrawlStopReason | null = null
  const enrichStats: EnrichStats = {
    detailApi: 0,
    detailPage: 0,
    openedDetailPages: 0,
    fontDecoded: 0,
    activePages: 0,
    activeJobs: 0
  }
  const saveCurrentPending = () => {
    if (collected.length === 0) return
    savePendingCrawl(stateFile, {
      items: collected,
      keys: collectedKeys,
      savedAt: new Date().toISOString()
    })
  }

  const isKnownJob = (sourceUrl: string) =>
    isProcessed(state, sourceUrl) || hasSeenJob(seenLedger, sourceUrl)

  const rememberRejected = (keys: string[]) => {
    if (keys.length === 0) return
    markSeenJobs(seenLedger, keys)
    saveSeenLedger(ledgerPath, seenLedger)
  }

  const selectQualityCandidates = (jobs: CapturedJob[]) => {
    const rejected: string[] = []
    const selection = selectBossCards({
      jobs,
      companyFilters,
      titleKeywords: args.titleKeywords,
      jobFilter: (job) => {
        const pass = couldPassJobQuality(job)
        if (!pass) rejected.push(job.sourceUrl)
        return pass
      },
      isProcessed: isKnownJob,
      collectedKeys,
      remaining: Math.min(effectiveLimit - collected.length, remainingQuota(state, dailyLimit))
    })
    rememberRejected(rejected)
    return selection
  }

  const processSelectedJobs = async (jobs: CapturedJob[]) => {
    for (const job of jobs) {
      if (remainingQuota(state, dailyLimit) <= 0) break
      if (collected.length >= effectiveLimit) break
      if (isKnownJob(job.sourceUrl) || collectedKeys.includes(job.sourceUrl)) {
        skippedExisting += 1
        continue
      }
      const enriched = await enrichSelectedJob(job, activeSession!, args, enrichStats)
      if (enriched.stopReason) {
        stopReason = enriched.stopReason
        break
      }
      const quality = assessJobQuality(enriched.job)
      if (!quality.ok) {
        qualityFiltered += 1
        filteredOut += 1
        if (isDefinitiveQualityRejection(quality.reason)) {
          rememberRejected([enriched.job.sourceUrl])
        }
        log(`质量过滤：跳过「${enriched.job.title}」(${quality.reason ?? 'unknown'})`)
        continue
      }
      const item = toBatchItem(enriched.job)
      chargeDailyUsage(state, 1)
      saveState(stateFile, state)
      collected.push(item)
      collectedKeys.push(enriched.job.sourceUrl)
    }
    saveCurrentPending()
  }

  if (args.activeApi && !stopReason) {
    let activeApiFailed = false
    for (let apiPage = 1; apiPage <= args.pages; apiPage += 1) {
      if (collected.length >= effectiveLimit) break
      if (remainingQuota(state, dailyLimit) <= 0) break
      if (apiPage > 1) await throttle(humanPageDelayMs(args.throttle))
      const apiUrl = buildJobListApiUrl({
        keyword: args.keyword,
        cityCode,
        page: apiPage,
        filters
      })
      const response = await activeSession.fetchJson(apiUrl)
      const risk = activeApiSignal(response) ?? (await activeSession.riskSignal())
      if (risk) {
        stopReason = stopReasonForSignal(risk)
        break
      }
      if (response.error || response.status < 200 || response.status >= 300) {
        log(`主动列表接口请求失败（第 ${apiPage} 页，status=${response.status}${response.error ? `，${response.error}` : ''}），回退页面可见 DOM 采集`)
        activeApiFailed = true
        break
      }
      const extracted = extractJobListResponse(response.body)
      if (extracted.code !== null && extracted.code !== 0 && extracted.code !== '0') {
        log(`主动列表接口返回 code=${extracted.code}${extracted.message ? `（${extracted.message}）` : ''}，回退页面可见 DOM 采集`)
        activeApiFailed = true
        break
      }
      enrichStats.activePages += 1
      enrichStats.activeJobs += extracted.jobs.length
      const selection = selectQualityCandidates(extracted.jobs)
      filteredOut += selection.filteredOut
      skippedExisting += selection.skippedExisting
      await processSelectedJobs(selection.selected)
      state.pageCursor = apiPage
      saveState(stateFile, state)
      log(`第 ${apiPage} 页主动接口：候选 ${extracted.jobs.length} 条（选中 ${selection.selected.length} 条，详情 API 累计 ${enrichStats.detailApi} 次、详情页累计 ${enrichStats.detailPage} 次），累计待导入 ${collected.length} 条`)
      if (stopReason) break
      if (remainingQuota(state, dailyLimit) <= 0) break
      if (extracted.hasMore === false) {
        log('主动列表接口提示没有更多职位，已到达列表底部')
        break
      }
    }
    if (!stopReason && activeApiFailed) {
      log('主动列表接口不可用，开始回退到页面可见 DOM/被动响应采集')
    } else if (!stopReason) {
      log(`主动接口采集完成：${enrichStats.activePages} 页 / ${enrichStats.activeJobs} 条候选`)
    }
  }

  const shouldScanDom = !stopReason && (!args.activeApi || enrichStats.activePages === 0)
  if (shouldScanDom) {
    let prevCardCount = -1
    let stagnantRounds = 0
    for (let round = 1; round <= args.pages; round += 1) {
      if (collected.length >= effectiveLimit) break
      if (round > 1) {
        for (const step of planHumanScroll()) {
          await activeSession.evaluate(buildScrollByJs(step.delta))
          await throttle(step.pauseMs)
        }
        await throttle(humanPageDelayMs(args.throttle))
      }

      let view: Record<string, unknown> = {}
      let signal = viewSignal(view)
      for (let attempt = 0; attempt < 12; attempt += 1) {
        await waitJittered(Math.max(1000, args.throttle / 2))
        view = await activeSession.evaluate(EXTRACT_JS)
        const latchedRisk = await activeSession.riskSignal()
        signal = latchedRisk?.kind === 'risk' ? latchedRisk : viewSignal(view)
        if (signal.kind === 'risk' || signal.kind === 'login' || signal.kind === 'empty') break
        const cards = viewJobs(view)
        if (signal.kind === 'ok' && cards.length > prevCardCount) break
      }

      const captured = await activeSession.readCapturedJobList()
      if (signal.kind === 'changed' && captured.jobs.length > 0) {
        signal = { kind: 'ok', reason: null }
      }
      const stop = stopReasonForSignal(signal)
      if (stop) {
        stopReason = stop
        break
      }

      const domJobs = viewJobs(view)
      const pageJobs = mergeCapturedJobs(domJobs, captured.jobs)
      const cardCount = domJobs.length
      if (cardCount < prevCardCount - 15) {
        log('检测到页面重新加载，重置滚动计数')
        prevCardCount = -1
        stagnantRounds = 0
      }
      const selection = selectQualityCandidates(pageJobs)
      filteredOut += selection.filteredOut
      skippedExisting += selection.skippedExisting
      await processSelectedJobs(selection.selected)
      if (stopReason) break
      state.pageCursor = round
      saveState(stateFile, state)
      log(`第 ${round} 轮滚动：页面 ${cardCount} 条（接口旁听 ${captured.jobs.length} 条），累计待导入 ${collected.length} 条`)
      const hasMore = captured.hasMore === false ? false : viewHasMore(view)
      if (!hasMore) {
        log(captured.hasMore === false ? '接口响应提示没有更多职位，已到达列表底部' : '页面提示没有更多职位，已到达列表底部')
        break
      }
      if (collected.length >= effectiveLimit) break
      if (cardCount <= prevCardCount) stagnantRounds += 1
      else stagnantRounds = 0
      prevCardCount = cardCount
      if (stagnantRounds >= 2) {
        log('连续两轮无新增卡片，已到达列表底部')
        break
      }
    }
  }
  log(`采集统计：主动接口 ${enrichStats.activePages} 页/${enrichStats.activeJobs} 条候选，详情 API ${enrichStats.detailApi} 条，详情页 ${enrichStats.detailPage} 条，字体解密 ${enrichStats.fontDecoded} 条，质量过滤 ${qualityFiltered} 条`)

  if (stopReason || collected.length === 0) {
    if (stopReason && collected.length > 0) saveCurrentPending()
    const isRisk = stopReason?.code === 'RISK_DETECTED'
    if (isRisk && stopReason) markRisk(state, stopReason.code, stopReason.message)
    saveState(stateFile, state)
    const warnings: string[] = []
    if (!stopReason && collected.length === 0 && filteredOut > 0) {
      warnings.push(`本地过滤条件（公司/标题/岗位质量）未匹配任何岗位：已本地过滤 ${filteredOut} 条（其中质量过滤 ${qualityFiltered} 条），并非 BOSS 无结果；请检查过滤参数或稍后重试`)
    }
    emit(buildEnvelope({
      ok: !stopReason,
      command: 'crawl:boss',
      driver: 'cdp',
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
    markSeenJobs(seenLedger, okKeys)
    saveSeenLedger(ledgerPath, seenLedger)
    saveState(stateFile, state)
    if (offset + 30 < collected.length) await waitJittered(1000)
  }
  clearPendingCrawl(stateFile)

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
    driver: 'cdp',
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
    driver: 'cdp',
    data: {},
    error: {
      code: cliError?.code ?? 'CRAWL_FAILED',
      message: error instanceof Error ? error.message : '未知错误'
    },
    hints: {
      next_actions: [],
      operator_actions: ['请确认本机 Chrome 已用调试端口启动并登录 BOSS 直聘，不要绕过平台风控']
    }
  }))
  process.exitCode = 1
})
.finally(async () => {
  await activeSession?.close().catch(() => {})
})
