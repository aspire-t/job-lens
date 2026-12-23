import type { BrowserContext } from '@playwright/test'
import { login, importBatch, type BossBatchItem } from './lib/boss-crawl/api'
import { buildEnvelope } from './lib/boss-crawl/envelope'
import { jitteredDelay } from './lib/boss-crawl/pacing'
import { isDetailUsable } from './lib/boss-crawl/selectors'
import {
  LoginRequiredError,
  PageChangedError,
  RiskStopError,
  assertNoRisk,
  gotoLoginPage,
  gotoNextPage,
  gotoSearchPage,
  isLoggedIn,
  openSession,
  readCards,
  readDetail,
  throttle
} from './lib/boss-crawl/session'
import {
  cooldownRemainingMs,
  createState,
  isProcessed,
  loadState,
  markProcessed,
  markRisk,
  remainingQuota,
  saveState,
  statePath,
  type CrawlState
} from './lib/boss-crawl/state'

class CliError extends Error {
  constructor(readonly code: string, message: string) {
    super(message)
  }
}

type Args = {
  keyword: string
  city: string
  cityCode: string
  limit: number
  pages: number
  throttle: number
  dailyLimit: number
  confirm: string
  profile: string
  api: string
  email: string
  invite: string
  stateDir: string
  resume: boolean
  login: boolean
}

function parseArgs() {
  const params = new Map<string, string>()
  const argv = process.argv.slice(2)
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index]
    if (!item.startsWith('--')) continue
    const equal = item.indexOf('=')
    if (equal > 0) {
      params.set(item.slice(2, equal), item.slice(equal + 1))
      continue
    }
    const key = item.slice(2)
    const next = argv[index + 1]
    if (next && !next.startsWith('--')) {
      params.set(key, next)
      index += 1
    } else {
      params.set(key, 'true')
    }
  }
  return params
}

function clamp(value: string | undefined, fallback: number, min: number, max: number) {
  const parsed = Number(value ?? fallback)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, Math.round(parsed)))
}

function getArgs(): Args {
  const params = parseArgs()
  return {
    keyword: params.get('keyword') ?? '',
    city: params.get('city') ?? '全国',
    cityCode: params.get('city-code') ?? '',
    limit: clamp(params.get('limit'), 10, 1, 30),
    pages: clamp(params.get('pages'), 3, 1, 10),
    throttle: clamp(params.get('throttle'), 4000, 1000, 30000),
    dailyLimit: clamp(params.get('daily-limit'), 30, 1, 200),
    confirm: params.get('confirm') ?? '',
    profile: params.get('profile') ?? './.boss-crawl-profile',
    api: params.get('api') ?? 'http://127.0.0.1:3000',
    email: params.get('email') ?? 'demo@joblens.local',
    invite: params.get('invite') ?? process.env.INVITE_CODE ?? 'JOBLENS-INVITE-2026',
    stateDir: params.get('state-dir') ?? './.boss-crawl',
    resume: params.get('resume') === 'true',
    login: params.get('login') === 'true'
  }
}

function emit(payload: unknown) {
  process.stdout.write(`${JSON.stringify(payload)}\n`)
}

function log(message: string) {
  process.stderr.write(`[boss-crawl] ${message}\n`)
}

const DEFAULT_HINTS = {
  next_actions: ['查看岗位工作台确认导入结果'],
  operator_actions: ['请遵守 BOSS 直聘服务协议，遇到安全验证请手动处理']
}

function waitJittered(ms: number) {
  return throttle(Math.max(1000, jitteredDelay(ms)))
}

async function runLogin(profile: string) {
  const context = await openSession(profile)
  const page = context.pages()[0] ?? await context.newPage()
  await gotoLoginPage(page)
  log('请在弹出的浏览器中点击「登录/注册」并扫码登录 BOSS 直聘，登录态将保存在本机 Profile')
  for (let attempt = 0; attempt < 300; attempt += 1) {
    await page.waitForTimeout(2000)
    if (await isLoggedIn(page)) {
      await context.close()
      emit(buildEnvelope({
        ok: true,
        command: 'crawl:boss',
        driver: 'playwright',
        data: { login: true, profile },
        hints: DEFAULT_HINTS
      }))
      return
    }
  }
  await context.close()
  throw new CliError('LOGIN_TIMEOUT', '等待登录超时，请重试 --login true')
}

async function main() {
  const args = getArgs()
  if (args.login) {
    await runLogin(args.profile)
    return
  }
  if (!args.keyword) throw new CliError('MISSING_KEYWORD', '请提供 --keyword')
  if (args.confirm !== 'true') throw new CliError('CONFIRM_REQUIRED', '请追加 --confirm true 确认由你主动触发采集')

  const stateFile = statePath(args.stateDir, args.keyword, args.city)
  let state: CrawlState = args.resume ? (loadState(stateFile) ?? createState(args.keyword, args.city, args.limit, args.dailyLimit)) : createState(args.keyword, args.city, args.limit, args.dailyLimit)
  if (state.keyword !== args.keyword || state.city !== args.city) {
    state = createState(args.keyword, args.city, args.limit, args.dailyLimit)
  }
  const cooldown = cooldownRemainingMs(state)
  if (cooldown > 0) {
    throw new CliError('COOLDOWN_ACTIVE', `风控冷却中，请约 ${Math.ceil(cooldown / 60000)} 分钟后再试（不要尝试绕过平台风控）`)
  }
  const quota = remainingQuota(state, args.dailyLimit)
  if (quota <= 0) throw new CliError('DAILY_QUOTA_REACHED', '今日采集配额已用完，请明日再试或调整 --daily-limit')
  const effectiveLimit = Math.min(args.limit, quota)
  saveState(stateFile, state)

  const collected: BossBatchItem[] = []
  const collectedKeys: string[] = []
  let riskError: RiskStopError | null = null
  let loginError: LoginRequiredError | null = null
  let pageChangedError: PageChangedError | null = null
  let context: BrowserContext | null = null
  const interrupt = () => {
    saveState(stateFile, state)
    emit(buildEnvelope({
      ok: false,
      command: 'crawl:boss',
      driver: 'playwright',
      data: { interrupted: true, collected: collected.length },
      error: { code: 'INTERRUPTED', message: '已中断并保存断点' },
      hints: DEFAULT_HINTS
    }))
    process.exit(130)
  }
  process.once('SIGINT', interrupt)

  try {
    context = await openSession(args.profile)
    const page = context.pages()[0] ?? await context.newPage()
    await gotoSearchPage(page, args.keyword, args.city, args.cityCode)
    await assertNoRisk(page)

    for (let cursor = state.pageCursor; cursor > 1; cursor -= 1) {
      const moved = await gotoNextPage(page)
      if (!moved) throw new CliError('CURSOR_INVALID', '断点页码超出当前可用结果页，请从头重试')
      await waitJittered(args.throttle)
    }

    for (let pageCursor = state.pageCursor; pageCursor <= args.pages; pageCursor += 1) {
      const cards = await readCards(page)
      for (const card of cards) {
        if (collected.length >= effectiveLimit) break
        if (isProcessed(state, card.href) || collectedKeys.includes(card.href)) continue
        await waitJittered(args.throttle)
        const detail = await readDetail(context, card.href)
        if (!isDetailUsable(detail)) {
          state.failures.push({ key: card.href, reason: '字段不足' })
          continue
        }
        collected.push({
          sourceUrl: card.href,
          title: detail.title || card.title,
          company: detail.company || card.company,
          city: detail.city || card.city || args.city,
          salary: detail.salary || card.salary || '面议',
          experience: detail.experience || '未注明',
          degree: detail.degree || '未注明',
          description: detail.description,
          publishStatus: detail.publishStatus !== 'unknown' ? detail.publishStatus : card.publishStatus,
          postedAt: detail.postedAt ?? card.postedAt,
          hrActiveLabel: detail.hrActiveLabel ?? card.hrActiveLabel,
          confirmed: true
        })
        collectedKeys.push(card.href)
        state.pageCursor = pageCursor
        saveState(stateFile, state)
      }
      if (collected.length >= effectiveLimit) break
      const moved = await gotoNextPage(page)
      if (!moved) break
      state.pageCursor = pageCursor + 1
      saveState(stateFile, state)
      await waitJittered(args.throttle)
    }
  } catch (error) {
    if (error instanceof RiskStopError) riskError = error
    else if (error instanceof LoginRequiredError) loginError = error
    else if (error instanceof PageChangedError) pageChangedError = error
    else throw error
  } finally {
    process.off('SIGINT', interrupt)
    if (context) await context.close()
  }

  if (loginError) {
    emit(buildEnvelope({
      ok: false,
      command: 'crawl:boss',
      driver: 'playwright',
      data: { keyword: args.keyword, city: args.city, collected: 0 },
      error: {
        code: loginError.code,
        message: loginError.message,
        details: { reason: loginError.reason, state_file: stateFile }
      },
      hints: {
        next_actions: ['先运行 npm run crawl:boss -- --login true，在浏览器中登录 BOSS 后重新采集'],
        operator_actions: ['请在你本机浏览器手动扫码登录 BOSS 直聘，登录态仅保存在本机 Profile，服务端不读取']
      }
    }))
    process.exitCode = 1
    return
  }

  if (riskError) {
    markRisk(state, riskError.code, riskError.message)
    saveState(stateFile, state)
    emit(buildEnvelope({
      ok: false,
      command: 'crawl:boss',
      driver: 'playwright',
      data: { keyword: args.keyword, city: args.city, collected: collected.length, state_file: stateFile },
      error: {
        code: riskError.code,
        message: riskError.message,
        details: {
          reason: riskError.reason,
          cooldown_until: state.cooldownUntil,
          state_file: stateFile
        }
      },
      hints: {
        next_actions: ['等待冷却结束后手动处理安全验证，再使用 --resume true 续跑'],
        operator_actions: ['不要尝试绕过平台风控，请在本机浏览器手动完成验证']
      }
    }))
    process.exitCode = 1
    return
  }

  if (pageChangedError) {
    saveState(stateFile, state)
    emit(buildEnvelope({
      ok: false,
      command: 'crawl:boss',
      driver: 'playwright',
      data: { keyword: args.keyword, city: args.city, collected: collected.length, state_file: stateFile },
      error: {
        code: pageChangedError.code,
        message: pageChangedError.message,
        details: { state_file: stateFile }
      },
      hints: {
        next_actions: ['确认 BOSS 搜索页结构或稍后重试'],
        operator_actions: ['请勿尝试绕过平台风控；页面改版时更新本机选择器']
      }
    }))
    process.exitCode = 1
    return
  }

  if (!collected.length) {
    emit(buildEnvelope({
      ok: true,
      command: 'crawl:boss',
      driver: 'playwright',
      data: { keyword: args.keyword, city: args.city, collected: 0, imported: 0, duplicate: 0, failed: 0 },
      hints: DEFAULT_HINTS
    }))
    return
  }

  log(`采集到 ${collected.length} 条岗位，开始提交本机导入接口`)
  const cookie = await login(args.api, args.email, args.invite)
  const imported = await importBatch(args.api, cookie, collected)
  const okKeys: string[] = []
  imported.results?.forEach((result, index) => {
    const key = collectedKeys[index]
    if (result.status === 'error') {
      state.failures.push({ key, reason: result.error ?? '导入失败' })
    } else {
      okKeys.push(key)
    }
  })
  markProcessed(state, okKeys, okKeys.length)
  saveState(stateFile, state)

  const counts = imported.counts ?? {
    imported: imported.results?.filter((item) => item.status === 'imported').length ?? 0,
    duplicate: imported.results?.filter((item) => item.status === 'duplicate').length ?? 0,
    failed: imported.results?.filter((item) => item.status === 'error').length ?? 0
  }
  emit(buildEnvelope({
    ok: true,
    command: 'crawl:boss',
    driver: 'playwright',
    data: {
      keyword: args.keyword,
      city: args.city,
      requested: effectiveLimit,
      collected: collected.length,
      imported: counts.imported,
      duplicate: counts.duplicate,
      failed: counts.failed,
      results: imported.results ?? [],
      warnings: imported.warnings ?? []
    },
    hints: DEFAULT_HINTS,
    extra: {
      pagination: { page: state.pageCursor, remaining_quota: remainingQuota(state, args.dailyLimit) }
    }
  }))
}

main().catch((error: unknown) => {
  const cliError = error instanceof CliError ? error : null
  emit(buildEnvelope({
    ok: false,
    command: 'crawl:boss',
    driver: 'playwright',
    data: {},
    error: {
      code: cliError?.code ?? 'CRAWL_FAILED',
      message: error instanceof Error ? error.message : '未知错误'
    },
    hints: {
      next_actions: [],
      operator_actions: ['请确认本机浏览器已登录 BOSS 直聘且页面可见，不要绕过平台风控']
    }
  }))
  process.exitCode = 1
})
