import { execFileSync } from 'child_process'
import { importBatch, login, type BossBatchItem } from './lib/boss-crawl/api'
import { hasRiskSignal } from './lib/boss-crawl/selectors'
import {
  createState,
  isProcessed,
  loadState,
  markProcessed,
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
  const anchors = Array.from(document.querySelectorAll('a[href*="/job_detail/"]'))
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
      title,
      company: company.slice(0, 60),
      city,
      salary,
      experience: exp,
      degree,
      description: lines.join('；').slice(0, 1000)
    });
  }
  const text = document.body?.innerText || '';
  return JSON.stringify({
    jobs,
    hasLogin: /登录\\/注册|请先登录/.test(text),
    hasRisk: /安全验证|验证码|滑动验证|访问频繁|操作过于频繁/.test(text),
    hasEmpty: /没有找到相关职位/.test(text)
  });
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
    pages: clamp(params.get('pages'), 1, 1, 10),
    limit: clamp(params.get('limit'), 30, 1, 30),
    throttle: clamp(params.get('throttle'), 3000, 500, 30000),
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

function envelope(data: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  return {
    ok: true,
    schema_version: '1.0',
    command: 'crawl:boss',
    driver: 'vagent-bridge',
    data,
    error: null,
    hints: {
      next_actions: ['查看岗位工作台确认导入结果'],
      operator_actions: ['请遵守 BOSS 直聘服务协议，遇到安全验证请手动处理']
    },
    ...extra
  }
}

type VbcliResult = { ok?: boolean; data?: unknown; error?: string; errorCode?: string }

function vbcli(bin: string, args: string[], stdin?: string): VbcliResult {
  const raw = execFileSync(bin, args, {
    input: stdin,
    encoding: 'utf8',
    timeout: 45000,
    env: { ...process.env, PATH: `${process.env.HOME}/.local/bin:${process.env.PATH ?? ''}` }
  })
  const start = raw.indexOf('{')
  if (start < 0) return { ok: true, data: raw.trim() }
  return JSON.parse(raw.slice(start)) as VbcliResult
}

function ensureSession(bin: string, url: string) {
  const status = vbcli(bin, ['status'])
  if (!status.ok || status.data === undefined) {
    vbcli(bin, ['daemon', '--workspace', 'user'])
  }
  const opened = vbcli(bin, ['tab-new', url])
  if (!opened.ok || !opened.data) {
    throw new CliError('SESSION_FAILED', opened.error ?? '无法打开 BOSS 标签页，请确认 vagent-bridge 扩展已连接')
  }
}

function callExec(bin: string, code: string): Record<string, unknown> {
  const result = vbcli(bin, ['exec', '--stdin'], code)
  if (!result.ok) {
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
  const quota = remainingQuota(state, args.dailyLimit)
  if (quota <= 0) throw new CliError('DAILY_QUOTA_REACHED', '今日采集配额已用完')
  const effectiveLimit = Math.min(args.limit, quota)
  saveState(stateFile, state)

  const collected: BossBatchItem[] = []
  const collectedKeys: string[] = []
  let cookie = ''

  log(`会话启动：关键词=${args.keyword} 城市=${args.city} 页数=${args.pages} 上限=${effectiveLimit}`)
  ensureSession(args.vbcli, searchUrl(args.keyword, cityCode, state.pageCursor))

  let stopReason: { code: string; message: string } | null = null
  let prevFirstUrl = ''
  for (let page = state.pageCursor; page <= args.pages; page += 1) {
    if (page > state.pageCursor) {
      const nav = vbcli(args.vbcli, ['navigate', searchUrl(args.keyword, cityCode, page)])
      if (!nav.ok) throw new Error(nav.error ?? `跳转到第 ${page} 页失败`)
      await throttle(Math.max(1500, args.throttle))
    }

    let view: Record<string, unknown> = {}
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await throttle(Math.max(800, args.throttle / 2))
      view = callExec(args.vbcli, EXTRACT_JS)
      const cards = (view.jobs ?? []) as Array<{ sourceUrl: string }>
      const firstUrl = cards[0]?.sourceUrl ?? ''
      const changed = !prevFirstUrl || (firstUrl !== '' && firstUrl !== prevFirstUrl)
      if (view.hasRisk || view.hasLogin || view.hasEmpty) break
      if (cards.length > 0 && changed) break
    }
    const first = (view.jobs ?? []) as Array<{ sourceUrl: string }>
    prevFirstUrl = first[0]?.sourceUrl ?? ''

    if (view.hasRisk) {
      stopReason = { code: 'RISK_DETECTED', message: '检测到安全验证或访问频繁提示，已停止；请手动处理' }
      break
    }
    if (view.hasLogin) {
      stopReason = { code: 'LOGIN_REQUIRED', message: '当前浏览器未登录 BOSS 直聘，请先在真实 Chrome 登录' }
      break
    }
    if (view.hasEmpty && (!view.jobs || (view.jobs as unknown[]).length === 0)) {
      stopReason = { code: 'NO_RESULTS', message: '没有找到相关职位，请检查关键词或城市（城市需使用 BOSS 城市代码）' }
      break
    }

    const pageJobs = (view.jobs ?? []) as BossBatchItem[]
    for (const job of pageJobs) {
      if (collected.length >= effectiveLimit) break
      if (isProcessed(state, job.sourceUrl) || collectedKeys.includes(job.sourceUrl)) continue
      collected.push({ ...job, confirmed: true })
      collectedKeys.push(job.sourceUrl)
    }
    state.pageCursor = page
    saveState(stateFile, state)
    log(`第 ${page} 页：读取 ${pageJobs.length} 条，累计待导入 ${collected.length} 条`)
    if (collected.length >= effectiveLimit) break
  }

  if (stopReason || collected.length === 0) {
    saveState(stateFile, state)
    emit({
      ...envelope({ keyword: args.keyword, city: args.city, collected: collected.length, state_file: stateFile }),
      ok: !stopReason,
      error: stopReason ?? null
    })
    if (stopReason) process.exitCode = 1
    return
  }

  log(`提交 ${collected.length} 条到本机导入接口`)
  if (!cookie) cookie = await login(args.api, args.email, args.invite)
  const imported = await importBatch(args.api, cookie, collected)
  const okKeys: string[] = []
  imported.results?.forEach((result, index) => {
    const key = collectedKeys[index]
    if (result.status === 'error') state.failures.push({ key, reason: result.error ?? '导入失败' })
    else okKeys.push(key)
  })
  markProcessed(state, okKeys, okKeys.length)
  saveState(stateFile, state)

  const counts = imported.counts ?? {
    imported: imported.results?.filter((item) => item.status === 'imported').length ?? 0,
    duplicate: imported.results?.filter((item) => item.status === 'duplicate').length ?? 0,
    failed: imported.results?.filter((item) => item.status === 'error').length ?? 0
  }
  emit(envelope({
    keyword: args.keyword,
    city: args.city,
    requested: effectiveLimit,
    collected: collected.length,
    imported: counts.imported,
    duplicate: counts.duplicate,
    failed: counts.failed,
    results: imported.results ?? [],
    warnings: imported.warnings ?? []
  }, {
    pagination: { page: state.pageCursor, remaining_quota: remainingQuota(state, args.dailyLimit) }
  }))
}

main().catch((error: unknown) => {
  const cliError = error instanceof CliError ? error : null
  emit({
    ok: false,
    schema_version: '1.0',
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
  })
  process.exitCode = 1
})
