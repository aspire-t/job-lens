import { describe, expect, it, vi } from 'vitest'
import { EXTRACT_JS, stopReasonForSignal, viewSignal } from '../../scripts/lib/boss-crawl/bridge'
import { latchedRiskSignal, observeResponse } from '../../scripts/lib/boss-crawl/page-risk'
import {
  matchesCompanyFilter,
  parseCompanyFilter,
  selectBossCards
} from '../../scripts/lib/boss-crawl/query'
import { classifyPageState } from '../../scripts/lib/boss-crawl/risk'
import {
  RiskStopError,
  assertNoRisk
} from '../../scripts/lib/boss-crawl/session'
import {
  cooldownRemainingMs,
  globalStatePath,
  loadGlobalState,
  loadState,
  markRisk,
  resolveCrawlState,
  saveState,
  statePath,
  createState
} from '../../scripts/lib/boss-crawl/state'
import { execFileSync } from 'child_process'
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve } from 'path'

function writeFakeVbcli(dir: string, mode: 'risk' | 'filtered' | 'jobs' | 'risk-after-jobs') {
  const file = join(dir, `fake-vbcli-${mode}.cjs`)
  const marker = join(dir, `fake-vbcli-${mode}.count`)
  const script = `#!/usr/bin/env node
const fs = require('fs')
const args = process.argv.slice(2)
const command = args[0]
if (command === 'status') {
  process.stdout.write(JSON.stringify({ ok: true, data: { ready: true } }) + '\\n')
  process.exit(0)
}
if (command === 'daemon') {
  process.stdout.write(JSON.stringify({ ok: true, data: {} }) + '\\n')
  process.exit(0)
}
if (command === 'tab-new') {
  process.stdout.write(JSON.stringify({ ok: true, data: { url: args[1] } }) + '\\n')
  process.exit(0)
}
if (command === 'exec') {
  if (process.env.BLOCK_GLOBAL_TMP) {
    try { fs.mkdirSync(process.env.BLOCK_GLOBAL_TMP, { recursive: true }) } catch {}
  }
  let code = ''
  try { code = fs.readFileSync(0, 'utf8') } catch {}
  if (code.includes('scrollTop')) {
    process.stdout.write(JSON.stringify({ ok: true, data: JSON.stringify({ scrolled: true, cards: 2 }) }) + '\\n')
    process.exit(0)
  }
  const mode = ${JSON.stringify(mode)}
  const filtered = [
    { sourceUrl: 'https://www.zhipin.com/job_detail/filtered-1.html', url: 'https://www.zhipin.com/web/geek/jobs', title: '前端工程师', company: '其他公司', city: '上海', salary: '面议', experience: '3-5年', degree: '本科', description: '前端开发', rawText: '前端工程师 面议 3-5年 本科' },
    { sourceUrl: 'https://www.zhipin.com/job_detail/filtered-2.html', url: 'https://www.zhipin.com/web/geek/jobs', title: '前端开发', company: '另一公司', city: '上海', salary: '面议', experience: '3-5年', degree: '本科', description: '前端开发', rawText: '前端开发 面议 3-5年 本科' }
  ]
  const collected = [
    { sourceUrl: 'https://www.zhipin.com/job_detail/aaaaaaaaaaaaaaaaaaaa.html', url: 'https://www.zhipin.com/web/geek/jobs', title: '前端工程师', company: '字节跳动', city: '上海', salary: '面议', experience: '3-5年', degree: '本科', description: '负责前端开发', rawText: '前端工程师 面议 3-5年 本科' },
    { sourceUrl: 'https://www.zhipin.com/job_detail/bbbbbbbbbbbbbbbbbbbb.html', url: 'https://www.zhipin.com/web/geek/jobs', title: '前端开发', company: '字节跳动', city: '上海', salary: '面议', experience: '3-5年', degree: '本科', description: '负责前端开发', rawText: '前端开发 面议 3-5年 本科' }
  ]
  const okPayload = { jobs: mode === 'filtered' ? filtered : collected, url: 'https://www.zhipin.com/web/geek/jobs', signal: { kind: 'ok', reason: null }, httpStatus: null }
  const riskPayload = { jobs: [], url: 'https://www.zhipin.com/web/geek/jobs', signal: { kind: 'risk', reason: 'risk_text' }, httpStatus: null }
  let payload = okPayload
  if (mode === 'risk') {
    payload = riskPayload
  } else if (mode === 'risk-after-jobs') {
    const marker = ${JSON.stringify(marker)}
    let count = 0
    try { count = Number(fs.readFileSync(marker, 'utf8')) || 0 } catch {}
    count += 1
    fs.writeFileSync(marker, String(count))
    payload = count <= 1 ? okPayload : riskPayload
  }
  process.stdout.write(JSON.stringify({ ok: true, data: JSON.stringify(payload) }) + '\\n')
  process.exit(0)
}
process.stdout.write(JSON.stringify({ ok: false, errorCode: 'UNKNOWN', error: 'unknown command' }) + '\\n')
process.exit(1)
`
  writeFileSync(file, script, 'utf8')
  chmodSync(file, 0o755)
  return file
}

function runVbcliCli(args: string[], env: Record<string, string> = {}) {
  const cli = resolve(process.cwd(), 'scripts/boss-vbcli-crawl.ts')
  const tsx = resolve(process.cwd(), 'node_modules/.bin/tsx')
  try {
    const stdout = execFileSync(tsx, [cli, ...args], {
      encoding: 'utf8',
      timeout: 30000,
      env: { ...process.env, ...env }
    })
    return { exitCode: 0, stdout }
  } catch (error) {
    const failure = error as { status?: number; stdout?: string }
    return { exitCode: failure.status ?? 1, stdout: failure.stdout ?? '' }
  }
}

function fakePassivePage(url: string) {
  return {
    url: () => url,
    evaluate: vi.fn(async () => ''),
    on: vi.fn()
  }
}

function fakeResponse(input: {
  url: string
  status: number
  headers?: Record<string, string>
  body?: unknown
}) {
  return {
    url: () => input.url,
    status: () => input.status,
    headers: () => input.headers ?? {},
    json: async () => input.body ?? {}
  }
}

type FakeCompanyNodeSpec = {
  text?: string
  innerText?: string
  textContent?: string
  hidden?: boolean
  ariaHidden?: string
  display?: string
  visibility?: string
  opacity?: string
  parentHidden?: boolean
  parentDisplay?: string
}

function evaluateExtractJs(input: {
  lines: string[]
  companyText?: string
  companyNodes?: FakeCompanyNodeSpec[]
}) {
  const specs = input.companyNodes ?? (input.companyText ? [{ text: input.companyText }] : [])
  const companySelectors = [
    '.company-name',
    '[class*="company-name"]',
    '[class*="companyName"]',
    '[class*="brand-name"]',
    '[class*="brandName"]'
  ]
  const makeNode = (spec: FakeCompanyNodeSpec) => {
    const parent = spec.parentHidden || spec.parentDisplay
      ? {
          hidden: spec.parentHidden,
          style: { display: spec.parentDisplay },
          getAttribute: (name: string) => {
            if (name === 'hidden') return spec.parentHidden ? '' : null
            if (name === 'aria-hidden') return spec.parentHidden ? 'true' : null
            return null
          },
          parentElement: null
        }
      : null
    return {
      innerText: spec.innerText ?? spec.text ?? '',
      textContent: spec.textContent ?? spec.text ?? '',
      hidden: spec.hidden ?? false,
      style: { display: spec.display, visibility: spec.visibility, opacity: spec.opacity },
      getAttribute: (name: string) => {
        if (name === 'hidden') return spec.hidden ? '' : null
        if (name === 'aria-hidden') return spec.ariaHidden ?? null
        return null
      },
      parentElement: parent
    }
  }
  const companyNodes = specs.map(makeNode)
  const card = {
    innerText: input.lines.join('\n'),
    querySelector: (selector: string) =>
      companySelectors.includes(selector) ? companyNodes[0] ?? null : null,
    querySelectorAll: (selector: string) =>
      companySelectors.includes(selector) ? companyNodes : []
  }
  const anchor = {
    href: 'https://www.zhipin.com/job_detail/abcdef1234567890.html',
    innerText: '前端工程师',
    closest: (selector: string) => (selector === 'li' ? card : null)
  }
  const fakeDocument = {
    querySelectorAll: (selector: string) =>
      selector.includes('ul.rec-job-list') ? [anchor] : [],
    body: { innerText: input.lines.join('\n') }
  }
  const fakeLocation = { href: 'https://www.zhipin.com/web/geek/jobs?query=前端' }
  const fakePerformance = { getEntriesByType: () => [] }
  const evaluate = new Function(
    'document',
    'location',
    'performance',
    `return ${EXTRACT_JS}`
  ) as (
    document: typeof fakeDocument,
    location: typeof fakeLocation,
    performance: typeof fakePerformance
  ) => string
  return JSON.parse(evaluate(fakeDocument, fakeLocation, fakePerformance)) as {
    jobs: Array<Record<string, string>>
    signal: { kind: string; reason: string | null }
  }
}

describe('BOSS 采集运行时风险与冷却', () => {
  it('被动观察到 429 响应时停止并返回 risk_status', async () => {
    const page = fakePassivePage('https://www.zhipin.com/web/geek/jobs?query=前端')
    await observeResponse(page as never, fakeResponse({
      url: 'https://www.zhipin.com/web/geek/jobs?query=前端',
      status: 429
    }) as never)
    expect(await latchedRiskSignal(page as never)).toMatchObject({
      kind: 'risk',
      reason: 'risk_status'
    })
  })

  it('被动观察到接口 code=37 时停止', async () => {
    const page = fakePassivePage('https://www.zhipin.com/web/geek/jobs?query=前端')
    await observeResponse(page as never, fakeResponse({
      url: 'https://www.zhipin.com/wapi/zpgeek/search/joblist.json?query=前端',
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: { code: 37, message: '访问频繁' }
    }) as never)
    expect(await latchedRiskSignal(page as never)).toMatchObject({
      kind: 'risk',
      reason: 'risk_code'
    })
  })

  it('观察到安全验证 URL 时立即停止而不是等待跳过', async () => {
    const securityUrl = 'https://www.zhipin.com/web/user/safety-check?_security_check=1'
    const page = fakePassivePage(securityUrl)
    await expect(assertNoRisk(page as never)).rejects.toBeInstanceOf(RiskStopError)
  })

  it('非 resume 启动也会读取并阻止已持久化的冷却', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-cooldown-'))
    try {
      const path = statePath(dir, '前端工程师', '上海')
      const now = new Date('2026-12-23T10:00:00.000Z')
      const state = createState('前端工程师', '上海', 10, 30)
      markRisk(state, 'RISK_DETECTED', '检测到安全验证', now)
      saveState(path, state)

      const normal = resolveCrawlState({
        stateFile: path,
        keyword: '前端工程师',
        city: '上海',
        limit: 10,
        dailyLimit: 30,
        resume: false,
        now: new Date(now.getTime() + 60_000)
      })
      const resumed = resolveCrawlState({
        stateFile: path,
        keyword: '前端工程师',
        city: '上海',
        limit: 10,
        dailyLimit: 30,
        resume: true,
        now: new Date(now.getTime() + 60_000)
      })
      expect(normal.cooldownMs).toBeGreaterThan(0)
      expect(resumed.cooldownMs).toBeGreaterThan(0)
      expect(normal.state.cooldownUntil).toBe('2026-12-23T10:30:00.000Z')
      expect(resumed.state.cooldownUntil).toBe('2026-12-23T10:30:00.000Z')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('非 resume 重置进度时保留冷却元数据', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-cooldown-reset-'))
    try {
      const path = statePath(dir, '前端工程师', '上海')
      const state = createState('前端工程师', '上海', 10, 30)
      state.pageCursor = 3
      state.processedKeys = ['old']
      state.lastRisk = { code: 'RISK_DETECTED', message: '历史风险', at: '2026-12-23T09:00:00.000Z' }
      state.cooldownUntil = '2026-12-23T09:30:00.000Z'
      saveState(path, state)

      const resolved = resolveCrawlState({
        stateFile: path,
        keyword: '前端工程师',
        city: '上海',
        limit: 10,
        dailyLimit: 30,
        resume: false,
        now: new Date('2026-12-23T10:00:00.000Z')
      })
      expect(resolved.state.pageCursor).toBe(1)
      expect(resolved.state.processedKeys).toEqual([])
      expect(resolved.state.lastRisk?.message).toBe('历史风险')
      expect(cooldownRemainingMs(resolved.state, new Date('2026-12-23T10:00:00.000Z'))).toBe(0)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('vbcli 在完整可见文本末尾识别风险，不因截断漏报', () => {
    const longText = '前端工程师 25-40K\n'.repeat(400) + '安全验证'
    const fakeDocument = {
      querySelectorAll: () => [],
      body: { innerText: longText }
    }
    const fakeLocation = { href: 'https://www.zhipin.com/web/geek/jobs?query=前端' }
    const fakePerformance = {
      getEntriesByType: () => []
    }
    const evaluate = new Function(
      'document',
      'location',
      'performance',
      `return ${EXTRACT_JS}`
    ) as (
      document: typeof fakeDocument,
      location: typeof fakeLocation,
      performance: typeof fakePerformance
    ) => string
    const payload = JSON.parse(evaluate(fakeDocument, fakeLocation, fakePerformance))
    expect(payload.signal).toMatchObject({ kind: 'risk', reason: 'risk_text' })
    expect(viewSignal(payload).kind).toBe('risk')
  })

  it('vbcli 根据 passive 响应状态识别 429', () => {
    const fakeDocument = {
      querySelectorAll: () => [],
      body: { innerText: '前端工程师 25-40K' }
    }
    const fakeLocation = { href: 'https://www.zhipin.com/web/geek/jobs?query=前端' }
    const fakePerformance = {
      getEntriesByType: (type: string) => type === 'navigation'
        ? [{ responseStatus: 429 }]
        : []
    }
    const evaluate = new Function(
      'document',
      'location',
      'performance',
      `return ${EXTRACT_JS}`
    ) as (
      document: typeof fakeDocument,
      location: typeof fakeLocation,
      performance: typeof fakePerformance
    ) => string
    const payload = JSON.parse(evaluate(fakeDocument, fakeLocation, fakePerformance))
    expect(viewSignal(payload)).toMatchObject({ kind: 'risk', reason: 'risk_status' })
  })

  it('vbcli 后续轮次页面改版时返回 PAGE_CHANGED', () => {
    const stop = stopReasonForSignal({ kind: 'changed', reason: 'page_changed' })
    expect(stop).toMatchObject({ code: 'PAGE_CHANGED', reason: 'page_changed' })
  })

  it('登录验证码文案归类为登录而不是风控', () => {
    const login = classifyPageState({
      url: 'https://www.zhipin.com/passport/login?callback=abc',
      text: '验证码登录'
    })
    expect(login).toMatchObject({ kind: 'login', reason: 'login_url' })
    const wall = classifyPageState({
      url: 'https://www.zhipin.com/web/geek/jobs',
      text: '验证码登录'
    })
    expect(wall.kind).toBe('login')
    expect(classifyPageState({ text: '请输入验证码' }).kind).toBe('risk')
  })

  it('vbcli CLI 遇到非法筛选时在打开浏览器和写入状态前返回失败信封', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-vbcli-invalid-'))
    try {
      const cli = resolve(process.cwd(), 'scripts/boss-vbcli-crawl.ts')
      const tsx = resolve(process.cwd(), 'node_modules/.bin/tsx')
      let stdout = ''
      let exitCode = 0
      try {
        stdout = execFileSync(tsx, [
          cli,
          '--keyword', '前端工程师',
          '--city', '上海',
          '--scale', '非法规模',
          '--confirm', 'true',
          '--state-dir', dir,
          '--vbcli', join(dir, 'missing-vbcli')
        ], { encoding: 'utf8', timeout: 30000 })
      } catch (error) {
        const failure = error as { status?: number; stdout?: string }
        exitCode = failure.status ?? 1
        stdout = failure.stdout ?? ''
      }
      expect(exitCode).toBe(1)
      const envelope = JSON.parse(stdout.trim()) as {
        ok: boolean
        data: Record<string, unknown>
        error: { code: string; message: string } | null
      }
      expect(envelope.ok).toBe(false)
      expect(envelope.error?.code).toBe('INVALID_FILTER')
      expect(envelope.error?.message).toContain('INVALID_FILTER:scale:非法规模')
      expect(readdirSync(dir)).toEqual([])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('vbcli CLI --help 优先于非法筛选并打印帮助', () => {
    const { exitCode, stdout } = runVbcliCli(['--help', '--scale', '非法规模'])
    expect(exitCode).toBe(0)
    expect(stdout).toContain('用法：')
    expect(stdout).toContain('--company')
    expect(stdout).toContain('--industry')
    expect(stdout).not.toContain('INVALID_FILTER')
  })

  it('vbcli CLI 拒绝超过 300 的 limit 与 daily-limit 且不写状态', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-vbcli-limit-'))
    try {
      const baseArgs = [
        '--keyword', '前端工程师',
        '--city', '上海',
        '--confirm', 'true',
        '--state-dir', dir,
        '--vbcli', join(dir, 'missing-vbcli')
      ]
      for (const [flag, value] of [['--limit', '301'], ['--daily-limit', '301']] as const) {
        const cli = resolve(process.cwd(), 'scripts/boss-vbcli-crawl.ts')
        const tsx = resolve(process.cwd(), 'node_modules/.bin/tsx')
        let stdout = ''
        let exitCode = 0
        try {
          stdout = execFileSync(tsx, [cli, ...baseArgs, flag, value], {
            encoding: 'utf8',
            timeout: 30000
          })
        } catch (error) {
          const failure = error as { status?: number; stdout?: string }
          exitCode = failure.status ?? 1
          stdout = failure.stdout ?? ''
        }
        expect(exitCode).toBe(1)
        const envelope = JSON.parse(stdout.trim()) as {
          ok: boolean
          error: { code: string; message: string } | null
        }
        expect(envelope.ok).toBe(false)
        expect(envelope.error?.code).toBe('LIMIT_EXCEEDED')
        expect(envelope.error?.message).toContain('300')
        expect(readdirSync(dir)).toEqual([])
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('EXTRACT_JS 优先读取公司专属节点而不是位置行，并可用于公司过滤', () => {
    const payload = evaluateExtractJs({
      lines: ['前端工程师', '20-30K', '上海·浦东新区', '3-5年', '本科', '城市误判行'],
      companyText: '字节跳动'
    })
    expect(payload.jobs).toHaveLength(1)
    expect(payload.jobs[0].company).toBe('字节跳动')
    expect(payload.jobs[0].city).toBe('上海')
    const matched = selectBossCards({
      jobs: payload.jobs as Array<{ sourceUrl: string; company?: string }>,
      companyFilters: parseCompanyFilter('字节跳动'),
      isProcessed: () => false,
      collectedKeys: []
    })
    expect(matched.selected).toHaveLength(1)
    expect(matched.filteredOut).toBe(0)
    const mismatched = selectBossCards({
      jobs: payload.jobs as Array<{ sourceUrl: string; company?: string }>,
      companyFilters: parseCompanyFilter('上海'),
      isProcessed: () => false,
      collectedKeys: []
    })
    expect(mismatched.selected).toHaveLength(0)
    expect(mismatched.filteredOut).toBe(1)
  })

  it('EXTRACT_JS 无公司专属节点时回退不会选中城市/薪资/经验/学历行', () => {
    const payload = evaluateExtractJs({
      lines: ['前端工程师', '20-30K', '上海·浦东新区', '3-5年', '本科', '字节跳动', '互联网', '1000-9999人']
    })
    expect(payload.jobs).toHaveLength(1)
    expect(payload.jobs[0].company).toBe('字节跳动')
    expect(payload.jobs[0].city).toBe('上海')
    const matched = selectBossCards({
      jobs: payload.jobs as Array<{ sourceUrl: string; company?: string }>,
      companyFilters: parseCompanyFilter('字节跳动'),
      isProcessed: () => false,
      collectedKeys: []
    })
    expect(matched.selected).toHaveLength(1)
    expect(matched.filteredOut).toBe(0)
  })

  it('EXTRACT_JS 跳过隐藏、透明、隐藏祖先与空 innerText 公司节点并选用后续可见节点', () => {
    const payload = evaluateExtractJs({
      lines: ['前端工程师', '20-30K', '上海·浦东新区', '3-5年', '本科'],
      companyNodes: [
        { text: '隐藏属性公司', hidden: true },
        { text: '隐藏aria公司', ariaHidden: 'true' },
        { text: '隐藏样式公司', display: 'none' },
        { text: '隐藏可见性公司', visibility: 'hidden' },
        { text: '隐藏透明公司', opacity: '0' },
        { text: '隐藏祖先公司', parentDisplay: 'none' },
        { text: '隐藏祖先aria公司', parentHidden: true },
        { innerText: '', textContent: '仅textContent文本' },
        { text: '字节跳动' }
      ]
    })
    expect(payload.jobs).toHaveLength(1)
    expect(payload.jobs[0].company).toBe('字节跳动')
    expect(matchesCompanyFilter(payload.jobs[0].company, parseCompanyFilter('字节跳动'))).toBe(true)
    const matched = selectBossCards({
      jobs: payload.jobs as Array<{ sourceUrl: string; company?: string }>,
      companyFilters: parseCompanyFilter('字节跳动'),
      isProcessed: () => false,
      collectedKeys: []
    })
    expect(matched.selected).toHaveLength(1)
    expect(matched.filteredOut).toBe(0)
  })

  it('EXTRACT_JS 仅有隐藏公司节点时返回空公司', () => {
    const payload = evaluateExtractJs({
      lines: ['前端工程师', '20-30K', '上海·浦东新区', '3-5年', '本科', '1000-9999人', '刚刚活跃'],
      companyNodes: [
        { text: '隐藏公司', display: 'none' },
        { text: '隐藏祖先公司', parentHidden: true },
        { innerText: '', textContent: '仅隐藏文本' }
      ]
    })
    expect(payload.jobs).toHaveLength(1)
    expect(payload.jobs[0].company).toBe('')
    const mismatched = selectBossCards({
      jobs: payload.jobs as Array<{ sourceUrl: string; company?: string }>,
      companyFilters: parseCompanyFilter('字节跳动'),
      isProcessed: () => false,
      collectedKeys: []
    })
    expect(mismatched.selected).toHaveLength(0)
    expect(mismatched.filteredOut).toBe(1)
  })

  it('EXTRACT_JS 无公司节点时拒绝技能、行业、招聘者与尾部噪声，仅接受唯一可验证公司行', () => {
    const payload = evaluateExtractJs({
      lines: [
        '前端工程师', '20-30K', '上海·浦东新区', '3-5年', '本科',
        'React', '字节跳动', '互联网', '1000-9999人', '刚刚活跃', '王女士', '软件开发'
      ]
    })
    expect(payload.jobs).toHaveLength(1)
    expect(payload.jobs[0].company).toBe('字节跳动')
    const matched = selectBossCards({
      jobs: payload.jobs as Array<{ sourceUrl: string; company?: string }>,
      companyFilters: parseCompanyFilter('字节跳动'),
      isProcessed: () => false,
      collectedKeys: []
    })
    expect(matched.selected).toHaveLength(1)
    expect(matched.filteredOut).toBe(0)
  })

  it('EXTRACT_JS 无公司节点且候选歧义或仅有噪声时返回空公司', () => {
    const ambiguous = evaluateExtractJs({
      lines: ['前端工程师', '20-30K', '上海·浦东新区', '3-5年', '本科', '字节跳动', '腾讯', '1000-9999人']
    })
    expect(ambiguous.jobs[0].company).toBe('')
    const noisy = evaluateExtractJs({
      lines: ['前端工程师', '20-30K', '上海·浦东新区', '3-5年', '本科', 'React', '1000-9999人', '刚刚活跃', '软件开发']
    })
    expect(noisy.jobs[0].company).toBe('')
  })

  it('vbcli CLI 风险停止路径包含 summary、filters、company 与 remaining_quota', () => {
    const root = mkdtempSync(join(tmpdir(), 'joblens-vbcli-stop-'))
    try {
      const fake = writeFakeVbcli(root, 'risk')
      const stateDir = join(root, 'state')
      const { exitCode, stdout } = runVbcliCli([
        '--keyword', '前端工程师',
        '--city', '上海',
        '--pages', '1',
        '--daily-limit', '5',
        '--salary', '20-50K',
        '--company', '字节',
        '--confirm', 'true',
        '--state-dir', stateDir,
        '--vbcli', fake
      ])
      expect(exitCode).toBe(1)
      const envelope = JSON.parse(stdout.trim()) as {
        ok: boolean
        data: {
          summary: Record<string, number>
          filters: Record<string, string>
          company: string
          warnings: string[]
        }
        error: { code: string } | null
        pagination: { round: number; remaining_quota: number }
      }
      expect(envelope.ok).toBe(false)
      expect(envelope.error?.code).toBe('RISK_DETECTED')
      expect(envelope.data.summary).toEqual({
        new: 0,
        existing: 0,
        failed: 0,
        skipped_existing: 0,
        filtered_out: 0
      })
      expect(envelope.data.filters).toEqual({ salary: '20-50K' })
      expect(envelope.data.company).toBe('字节')
      expect(envelope.data.warnings).toEqual([])
      expect(envelope.pagination).toMatchObject({ round: 1, remaining_quota: 5 })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('vbcli CLI 成功但全部被公司过滤时返回 summary 并提示本地过滤', () => {
    const root = mkdtempSync(join(tmpdir(), 'joblens-vbcli-filtered-'))
    try {
      const fake = writeFakeVbcli(root, 'filtered')
      const stateDir = join(root, 'state')
      const { exitCode, stdout } = runVbcliCli([
        '--keyword', '前端工程师',
        '--city', '上海',
        '--pages', '1',
        '--daily-limit', '7',
        '--company', '字节',
        '--salary', '405',
        '--confirm', 'true',
        '--state-dir', stateDir,
        '--vbcli', fake
      ])
      expect(exitCode).toBe(0)
      const envelope = JSON.parse(stdout.trim()) as {
        ok: boolean
        data: {
          collected: number
          summary: Record<string, number>
          filters: Record<string, string>
          company: string
          warnings: string[]
        }
        error: unknown
        pagination: { round: number; remaining_quota: number }
      }
      expect(envelope.ok).toBe(true)
      expect(envelope.error).toBeNull()
      expect(envelope.data.collected).toBe(0)
      expect(envelope.data.summary).toEqual({
        new: 0,
        existing: 0,
        failed: 0,
        skipped_existing: 0,
        filtered_out: 2
      })
      expect(envelope.data.filters).toEqual({ salary: '405' })
      expect(envelope.data.company).toBe('字节')
      expect(envelope.data.warnings.join('\n')).toContain('本地公司过滤')
      expect(envelope.data.warnings.join('\n')).toContain('并非 BOSS 无结果')
      expect(envelope.pagination).toMatchObject({ round: 1, remaining_quota: 7 })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('vbcli CLI 采集成功后导入失败仍按采集条数扣减全局配额，重启与更换查询共享', () => {
    const root = mkdtempSync(join(tmpdir(), 'joblens-vbcli-quota-fail-'))
    try {
      const fake = writeFakeVbcli(root, 'jobs')
      const stateDir = join(root, 'state')
      const first = runVbcliCli([
        '--keyword', '前端工程师',
        '--city', '上海',
        '--pages', '1',
        '--limit', '5',
        '--daily-limit', '5',
        '--api', 'http://127.0.0.1:1',
        '--confirm', 'true',
        '--state-dir', stateDir,
        '--vbcli', fake
      ])
      expect(first.exitCode).toBe(1)
      const globalState = JSON.parse(readFileSync(globalStatePath(stateDir), 'utf8')) as {
        daily: { date: string; count: number }
      }
      expect(globalState.daily.count).toBe(2)

      const riskFake = writeFakeVbcli(root, 'risk')
      const second = runVbcliCli([
        '--keyword', '后端工程师',
        '--city', '北京',
        '--pages', '1',
        '--limit', '5',
        '--daily-limit', '5',
        '--confirm', 'true',
        '--state-dir', stateDir,
        '--vbcli', riskFake
      ])
      expect(second.exitCode).toBe(1)
      const envelope = JSON.parse(second.stdout.trim()) as {
        error: { code: string } | null
        data: { requested: number }
        pagination: { remaining_quota: number }
      }
      expect(envelope.error?.code).toBe('RISK_DETECTED')
      expect(envelope.data.requested).toBe(3)
      expect(envelope.pagination.remaining_quota).toBe(3)
      const afterRestart = JSON.parse(readFileSync(globalStatePath(stateDir), 'utf8')) as {
        daily: { count: number }
      }
      expect(afterRestart.daily.count).toBe(2)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('vbcli CLI 收集中全局账本写入失败时不推进查询文件，避免重启漏扣配额', () => {
    const root = mkdtempSync(join(tmpdir(), 'joblens-vbcli-global-fail-'))
    try {
      const fake = writeFakeVbcli(root, 'jobs')
      const stateDir = join(root, 'state')
      const queryPath = statePath(stateDir, '前端工程师', '上海')
      const { exitCode, stdout } = runVbcliCli([
        '--keyword', '前端工程师',
        '--city', '上海',
        '--pages', '1',
        '--limit', '5',
        '--daily-limit', '5',
        '--confirm', 'true',
        '--state-dir', stateDir,
        '--vbcli', fake
      ], {
        BLOCK_GLOBAL_TMP: `${globalStatePath(stateDir)}.tmp`
      })
      expect(exitCode).toBe(1)
      const envelope = JSON.parse(stdout.trim()) as {
        ok: boolean
        error: { code: string } | null
      }
      expect(envelope.ok).toBe(false)
      expect(envelope.error?.code).toBe('CRAWL_FAILED')
      expect(loadGlobalState(globalStatePath(stateDir))?.daily.count).toBe(0)
      expect(loadState(queryPath)?.daily.count).toBe(0)
      rmSync(`${globalStatePath(stateDir)}.tmp`, { recursive: true, force: true })

      const riskFake = writeFakeVbcli(root, 'risk')
      const retry = runVbcliCli([
        '--keyword', '前端工程师',
        '--city', '上海',
        '--pages', '1',
        '--limit', '5',
        '--daily-limit', '5',
        '--confirm', 'true',
        '--state-dir', stateDir,
        '--vbcli', riskFake
      ])
      expect(retry.exitCode).toBe(1)
      const retryEnvelope = JSON.parse(retry.stdout.trim()) as {
        error: { code: string } | null
        pagination: { remaining_quota: number }
      }
      expect(retryEnvelope.error?.code).toBe('RISK_DETECTED')
      expect(retryEnvelope.pagination.remaining_quota).toBe(5)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('vbcli CLI 采集后触发风控仍扣减已采集配额并写入冷却', () => {
    const root = mkdtempSync(join(tmpdir(), 'joblens-vbcli-quota-risk-'))
    try {
      const fake = writeFakeVbcli(root, 'risk-after-jobs')
      const stateDir = join(root, 'state')
      const { exitCode, stdout } = runVbcliCli([
        '--keyword', '前端工程师',
        '--city', '上海',
        '--pages', '2',
        '--limit', '5',
        '--daily-limit', '5',
        '--confirm', 'true',
        '--state-dir', stateDir,
        '--vbcli', fake
      ])
      expect(exitCode).toBe(1)
      const envelope = JSON.parse(stdout.trim()) as {
        ok: boolean
        error: { code: string } | null
        data: { collected: number }
        pagination: { remaining_quota: number }
      }
      expect(envelope.ok).toBe(false)
      expect(envelope.error?.code).toBe('RISK_DETECTED')
      expect(envelope.data.collected).toBe(2)
      expect(envelope.pagination.remaining_quota).toBe(3)
      const globalState = JSON.parse(readFileSync(globalStatePath(stateDir), 'utf8')) as {
        daily: { count: number }
        cooldownUntil: string | null
      }
      expect(globalState.daily.count).toBe(2)
      expect(globalState.cooldownUntil).toBeTruthy()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('vbcli CLI --check 输出结构化自检且不写状态', () => {
    const root = mkdtempSync(join(tmpdir(), 'joblens-vbcli-check-'))
    try {
      const fake = writeFakeVbcli(root, 'jobs')
      const stateDir = join(root, 'state')
      const { exitCode, stdout } = runVbcliCli([
        '--check',
        '--keyword', '前端工程师',
        '--city', '上海',
        '--state-dir', stateDir,
        '--vbcli', fake
      ])
      expect(exitCode).toBe(0)
      const envelope = JSON.parse(stdout.trim()) as {
        ok: boolean
        command: string
        data: { checks: Array<{ name: string; ok: boolean }> }
      }
      expect(envelope.ok).toBe(true)
      expect(envelope.command).toBe('crawl:boss:check')
      expect(envelope.data.checks.map((item) => item.name)).toEqual(['vbcli', 'daemon', 'extension', 'boss_login'])
      expect(envelope.data.checks.every((item) => item.ok)).toBe(true)
      expect(existsSync(stateDir)).toBe(false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('vbcli CLI --check 在 vbcli 不可用时返回失败信封', () => {
    const root = mkdtempSync(join(tmpdir(), 'joblens-vbcli-check-fail-'))
    try {
      const { exitCode, stdout } = runVbcliCli([
        '--check',
        '--vbcli', join(root, 'missing-vbcli')
      ])
      expect(exitCode).toBe(1)
      const envelope = JSON.parse(stdout.trim()) as {
        ok: boolean
        error: { code: string } | null
        data: { checks: Array<{ name: string; ok: boolean }> }
      }
      expect(envelope.ok).toBe(false)
      expect(envelope.error?.code).toBe('CHECK_FAILED')
      expect(envelope.data.checks.find((item) => item.name === 'vbcli')?.ok).toBe(false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('vbcli CLI --diff-base 缺失时在采集前报错', () => {
    const root = mkdtempSync(join(tmpdir(), 'joblens-vbcli-diffbase-'))
    try {
      const fake = writeFakeVbcli(root, 'jobs')
      const { exitCode, stdout } = runVbcliCli([
        '--keyword', '前端工程师',
        '--city', '上海',
        '--diff-base', join(root, 'missing.json'),
        '--confirm', 'true',
        '--state-dir', join(root, 'state'),
        '--vbcli', fake
      ])
      expect(exitCode).toBe(1)
      const envelope = JSON.parse(stdout.trim()) as { ok: boolean; error: { code: string } | null }
      expect(envelope.ok).toBe(false)
      expect(envelope.error?.code).toBe('DIFF_BASE_NOT_FOUND')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('vbcli CLI 采集结果标记 is_new 并保存快照供下轮对比', async () => {
    const { spawn } = await import('child_process')
    const { createServer } = await import('http')
    const server = createServer((req, res) => {
      let body = ''
      req.on('data', (chunk) => { body += chunk })
      req.on('end', () => {
        res.setHeader('content-type', 'application/json')
        if (req.url === '/api/auth/login') {
          res.setHeader('set-cookie', 'joblens_session=test; Path=/')
          res.end(JSON.stringify({ user: { id: 'u1', email: 'demo@joblens.local' } }))
          return
        }
        if (req.url === '/api/imports/boss/batch') {
          const items = (JSON.parse(body || '{}') as { items?: unknown[] }).items ?? []
          res.end(JSON.stringify({
            ok: true,
            results: items.map((_, index) => ({ status: 'imported', jobId: `job-${index}`, score: 80 })),
            counts: { imported: items.length, duplicate: 0, failed: 0 },
            warnings: []
          }))
          return
        }
        res.statusCode = 404
        res.end('{}')
      })
    })
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()))
    const address = server.address()
    const port = typeof address === 'object' && address ? address.port : 0
    const runAsync = (args: string[]) => new Promise<{ exitCode: number; stdout: string }>((done) => {
      const child = spawn(
        resolve(process.cwd(), 'node_modules/.bin/tsx'),
        [resolve(process.cwd(), 'scripts/boss-vbcli-crawl.ts'), ...args]
      )
      let stdout = ''
      child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString('utf8') })
      child.on('close', (code: number | null) => done({ exitCode: code ?? 1, stdout }))
    })
    const root = mkdtempSync(join(tmpdir(), 'joblens-vbcli-isnew-'))
    try {
      const fake = writeFakeVbcli(root, 'jobs')
      const stateDir = join(root, 'state')
      const baseArgs = [
        '--keyword', '前端工程师',
        '--city', '上海',
        '--pages', '1',
        '--limit', '5',
        '--throttle', '1000',
        '--confirm', 'true',
        '--state-dir', stateDir,
        '--api', `http://127.0.0.1:${port}`,
        '--vbcli', fake
      ]
      // 首次运行无历史快照，自动基准为空，全部 is_new=true，并生成当天快照
      const first = await runAsync(baseArgs)
      expect(first.exitCode).toBe(0)
      const firstEnvelope = JSON.parse(first.stdout.trim()) as {
        ok: boolean
        data: { results: Array<{ isNew: boolean }>; diff: { newCount: number; existingCount: number; snapshot_file: string } }
      }
      expect(firstEnvelope.ok).toBe(true)
      expect(firstEnvelope.data.results.every((item) => item.isNew)).toBe(true)
      expect(firstEnvelope.data.diff.newCount).toBe(2)
      expect(firstEnvelope.data.diff.snapshot_file).toBeTruthy()

      // 以第一轮快照为基准，第二轮全部 is_new=false
      const second = await runAsync([...baseArgs, '--diff-base', firstEnvelope.data.diff.snapshot_file])
      expect(second.exitCode).toBe(0)
      const secondEnvelope = JSON.parse(second.stdout.trim()) as {
        data: { results: Array<{ isNew: boolean }>; diff: { newCount: number; existingCount: number } }
      }
      expect(secondEnvelope.data.results.every((item) => item.isNew === false)).toBe(true)
      expect(secondEnvelope.data.diff.newCount).toBe(0)
      expect(secondEnvelope.data.diff.existingCount).toBe(2)
    } finally {
      server.closeAllConnections()
      await new Promise<void>((done) => server.close(() => done()))
      rmSync(root, { recursive: true, force: true })
    }
  }, 30000)
})
