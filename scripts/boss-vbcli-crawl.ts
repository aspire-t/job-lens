import { execFileSync } from 'child_process'
import { parseFreshness } from '../src/lib/freshness'
import { importBatch, login, type BossBatchItem, type BossBatchResponse } from './lib/boss-crawl/api'
import { buildEnvelope } from './lib/boss-crawl/envelope'
import { jitteredDelay } from './lib/boss-crawl/pacing'
import { classifyPageState } from './lib/boss-crawl/risk'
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
  pages: number
  limit: number
  throttle: number
  dailyLimit: number
  confirm: string
  api: string
  email: string
  invite: string
  stateDir: string
  resume: boolean
  vbcli: string
}

const CITY_CODES: Record<string, string> = {
  全国: '100000000',
  北京: '101010100',
  上海: '101020100',
  广州: '101280100',
  深圳: '101280600',
  杭州: '101210100',
  成都: '101270100',
  武汉: '101200100',
  南京: '101190100',
  苏州: '101190400',
  重庆: '101040100',
  西安: '101110100',
  天津: '101030100',
  长沙: '101250100',
  郑州: '101180100',
  青岛: '101120200',
  合肥: '101220100',
  厦门: '101230200',
  宁波: '101210400',
  东莞: '101280800',
  佛山: '101280500'
}

// 在真实 Chrome 页面上下文执行的卡片提取脚本（只读当前可见 DOM）
const EXTRACT_JS = `(() => {
  const anchors = Array.from(document.querySelectorAll('ul.rec-job-list a[href*="/job_detail/"]'))
    .filter(a => a.href.includes('/job_detail/') && a.href.length > 40);
  const seen = new Set();
  const jobs = [];
  for (const a of anchors) {
    const cleanUrl = a.href.split('?')[0];
    if (seen.has(cleanUrl)) continue;
    seen.add(cleanUrl);
    const title = (a.innerText || '').trim();
    if (!title || title === '查看更多信息') continue;
    let card = a.closest('li');
    if (!card || (card.innerText || '').length < 10) card = a.closest('div[class*="job-card"]') || a.parentElement?.parentElement;
    const lines = (card?.innerText || '').split('\\n').map(s => s.trim()).filter(Boolean);
    const pick = (re) => lines.find(l => re.test(l)) || '';
    const salaryRaw = pick(/K|薪|面议|元/) || '';
    const exp = pick(/年|经验不限|在校|应届/) || '未注明';
    const degree = pick(/本科|大专|硕士|博士|学历不限|高中|中专/) || '未注明';
    const cityLine = lines.find(l => l.includes('·') && !l.includes('K')) || '';
    const city = cityLine.split('·')[0] || '上海';
    const companyIdx = lines.findIndex(l => l === salaryRaw);
    const company = (companyIdx >= 0 && lines[companyIdx + 3]) ? lines[companyIdx + 3] : (lines[lines.length - 1] || '未注明');
    const salary = /[\\uE000-\\uF8FF]/.test(salaryRaw) ? '面议' : (salaryRaw || '面议');
    jobs.push({
      sourceUrl: cleanUrl,
      url: location.href,
      title,
      company: company.slice(0, 60),
      city,
      salary,
      experience: exp,
      degree,
      description: lines.join('；').slice(0, 1000),
      rawText: lines.join('；').slice(0, 2000)
    });
  }
  const text = (document.body?.innerText || '').slice(0, 5000);
  return JSON.stringify({ jobs, url: location.href, text });
})()`

// 在真实 Chrome 页面上下文执行的滚动脚本：滚到列表容器底部触发懒加载
const SCROLL_JS = `(() => {
  const els = Array.from(document.querySelectorAll('*'))
    .filter(e => e.scrollHeight > e.clientHeight + 100 && e.clientHeight > 400);
  const scroller = els.sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
  if (scroller) {
    scroller.scrollTop = scroller.scrollHeight;
    scroller.dispatchEvent(new Event('scroll', { bubbles: true }));
  }
  window.scrollTo(0, document.documentElement.scrollHeight);
  return JSON.stringify({ scrolled: !!scroller, cards: document.querySelectorAll('ul.rec-job-list li.job-card-box').length });
})()`

function parseArgs(): Args {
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
  const clamp = (value: string | undefined, fallback: number, min: number, max: number) => {
    const parsed = Number(value ?? fallback)
    return Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.round(parsed))) : fallback
  }
  return {
    keyword: params.get('keyword') ?? '',
    city: params.get('city') ?? '全国',
    pages: clamp(params.get('pages'), 8, 1, 20),
    limit: clamp(params.get('limit'), 60, 1, 200),
    throttle: clamp(params.get('throttle'), 3000, 1000, 30000),
    dailyLimit: clamp(params.get('daily-limit'), 30, 1, 200),
    confirm: params.get('confirm') ?? '',
    api: params.get('api') ?? 'http://127.0.0.1:3000',
    email: params.get('email') ?? 'demo@joblens.local',
    invite: params.get('invite') ?? process.env.INVITE_CODE ?? 'JOBLENS-INVITE-2026',
    stateDir: params.get('state-dir') ?? './.boss-crawl',
    resume: params.get('resume') === 'true',
    vbcli: params.get('vbcli') ?? 'vbcli'
  }
}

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

type VbcliRawJob = {
  sourceUrl: string
  url?: string
  title: string
  company: string
  city: string
  salary: string
  experience: string
  degree: string
  description: string
  rawText?: string
}

function viewJobs(view: Record<string, unknown>) {
  return Array.isArray(view.jobs) ? view.jobs as VbcliRawJob[] : []
}

function viewSignal(view: Record<string, unknown>) {
  return classifyPageState({
    url: typeof view.url === 'string' ? view.url : '',
    text: typeof view.text === 'string' ? view.text : '',
    cardCount: viewJobs(view).length
  })
}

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
      const retry = vbcli(bin, ['exec', '--stdin'], code)
      if (retry.ok) {
        const raw = typeof retry.data === 'string' ? retry.data : JSON.stringify(retry.data)
        return JSON.parse(raw) as Record<string, unknown>
      }
      throw new CliError('SESSION_EXPIRED', retry.error ?? '重新连接浏览器会话失败，请手动确认')
    }
    if (result.errorCode === 'workspace_not_bound') {
      throw new CliError('SESSION_EXPIRED', '浏览器会话已释放，请重新执行本命令')
    }
    throw new Error(result.error ?? '页面脚本执行失败')
  }
  const raw = typeof result.data === 'string' ? result.data : JSON.stringify(result.data)
  return JSON.parse(raw) as Record<string, unknown>
}

function searchUrl(keyword: string, cityCode: string, page: number) {
  const url = new URL('https://www.zhipin.com/web/geek/jobs')
  url.searchParams.set('query', keyword)
  if (cityCode) url.searchParams.set('city', cityCode)
  if (page > 1) url.searchParams.set('page', String(page))
  return url.toString()
}

function throttle(ms: number) {
  return new Promise<void>((done) => setTimeout(done, ms))
}

function waitJittered(ms: number) {
  return throttle(Math.max(1000, jitteredDelay(ms)))
}

async function main() {
  const args = parseArgs()
  if (!args.keyword) throw new CliError('MISSING_KEYWORD', '请提供 --keyword')
  if (args.confirm !== 'true') throw new CliError('CONFIRM_REQUIRED', '请追加 --confirm true 确认由你主动触发采集')

  const cityCode = CITY_CODES[args.city] ?? (/^\d{9}$/.test(args.city) ? args.city : '')
  const stateFile = statePath(args.stateDir, args.keyword, args.city)
  let state: CrawlState = args.resume
    ? (loadState(stateFile) ?? createState(args.keyword, args.city, args.limit, args.dailyLimit))
    : createState(args.keyword, args.city, args.limit, args.dailyLimit)
  if (state.keyword !== args.keyword || state.city !== args.city) {
    state = createState(args.keyword, args.city, args.limit, args.dailyLimit)
  }
  const cooldown = cooldownRemainingMs(state)
  if (cooldown > 0) {
    throw new CliError('COOLDOWN_ACTIVE', `风控冷却中，请约 ${Math.ceil(cooldown / 60000)} 分钟后再试（不要尝试绕过平台风控）`)
  }
  const quota = remainingQuota(state, args.dailyLimit)
  if (quota <= 0) throw new CliError('DAILY_QUOTA_REACHED', '今日采集配额已用完')
  const effectiveLimit = Math.min(args.limit, quota)
  saveState(stateFile, state)

  const collected: BossBatchItem[] = []
  const collectedKeys: string[] = []
  let cookie = ''

  log(`会话启动：关键词=${args.keyword} 城市=${args.city} 滚动轮次=${args.pages} 上限=${effectiveLimit}`)
  ensureSession(args.vbcli, searchUrl(args.keyword, cityCode, 1))

  const searchPage = searchUrl(args.keyword, cityCode, 1)
  let stopReason: { code: string; message: string; reason: string | null } | null = null
  let prevCardCount = -1
  let stagnantRounds = 0
  for (let round = 1; round <= args.pages; round += 1) {
    if (round > 1) {
      await callExec(args.vbcli, SCROLL_JS, searchPage)
      await waitJittered(Math.max(1500, args.throttle))
    }

    let view: Record<string, unknown> = {}
    let signal = classifyPageState({ text: '', cardCount: 0 })
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await waitJittered(Math.max(1000, args.throttle / 2))
      view = await callExec(args.vbcli, EXTRACT_JS, searchPage)
      signal = viewSignal(view)
      if (signal.kind === 'risk' || signal.kind === 'login' || signal.kind === 'empty') break
      const cards = viewJobs(view)
      if (signal.kind === 'ok' && cards.length > prevCardCount) break
    }

    if (signal.kind === 'risk') {
      stopReason = {
        code: 'RISK_DETECTED',
        message: '检测到安全验证或访问频繁提示，已停止；请手动处理',
        reason: signal.reason
      }
      break
    }
    if (signal.kind === 'login') {
      stopReason = {
        code: 'LOGIN_REQUIRED',
        message: '当前浏览器未登录 BOSS 直聘，请先在真实 Chrome 登录',
        reason: signal.reason
      }
      break
    }
    if (signal.kind === 'empty') {
      stopReason = {
        code: 'NO_RESULTS',
        message: '没有找到相关职位，请检查关键词或城市（城市需使用 BOSS 城市代码）',
        reason: signal.reason
      }
      break
    }

    const pageJobs = viewJobs(view)
    const cardCount = pageJobs.length
    if (signal.kind === 'changed' && cardCount === 0) {
      if (round === 1 || collected.length === 0) {
        stopReason = {
          code: 'PAGE_CHANGED',
          message: '页面未发现岗位卡片，可能已改版或未加载完成',
          reason: signal.reason
        }
        break
      }
      log('当前滚动未发现岗位卡片，停止继续滚动')
      break
    }
    if (cardCount < prevCardCount - 15) {
      log('检测到页面重新加载，重置滚动计数')
      prevCardCount = -1
      stagnantRounds = 0
    }
    for (const job of pageJobs) {
      if (collected.length >= effectiveLimit) break
      if (isProcessed(state, job.sourceUrl) || collectedKeys.includes(job.sourceUrl)) continue
      const freshness = parseFreshness(job.rawText ?? job.description)
      collected.push({
        sourceUrl: job.sourceUrl,
        title: job.title,
        company: job.company,
        city: job.city,
        salary: job.salary,
        experience: job.experience,
        degree: job.degree,
        description: job.description,
        ...freshness,
        confirmed: true
      })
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
    emit(buildEnvelope({
      ok: !stopReason,
      command: 'crawl:boss',
      driver: 'vagent-bridge',
      data: { keyword: args.keyword, city: args.city, collected: collected.length, state_file: stateFile },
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
        : DEFAULT_HINTS
    }))
    if (stopReason) process.exitCode = 1
    return
  }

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
    markProcessed(state, okKeys, okKeys.length)
    saveState(stateFile, state)
    if (offset + 30 < collected.length) await waitJittered(1000)
  }

  const counts = {
    imported: allResults.filter((item) => item.status === 'imported').length,
    duplicate: allResults.filter((item) => item.status === 'duplicate').length,
    failed: allResults.filter((item) => item.status === 'error').length
  }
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
      results: allResults,
      warnings: allWarnings
    },
    hints: DEFAULT_HINTS,
    extra: {
      pagination: { round: state.pageCursor, remaining_quota: remainingQuota(state, args.dailyLimit) }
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
