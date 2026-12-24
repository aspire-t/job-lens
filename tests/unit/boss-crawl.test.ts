import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { buildEnvelope } from '../../scripts/lib/boss-crawl/envelope'
import { parseFreshnessParts, parseHrActiveLabel } from '../../src/lib/freshness'
import { jitteredDelay } from '../../scripts/lib/boss-crawl/pacing'
import { classifyPageState } from '../../scripts/lib/boss-crawl/risk'
import { extractJobDetail, hasRiskSignal, isDetailUsable, withFreshness } from '../../scripts/lib/boss-crawl/selectors'

type FakeElement = {
  textContent: string
  innerText: string
  hidden?: boolean
  style?: { display?: string; visibility?: string }
  getAttribute: (name: string) => string | null
  querySelector: (selector: string) => FakeElement | null
}

function fakeElement(
  text: string,
  options: {
    hidden?: boolean
    display?: string
    visibility?: string
    querySelector?: (selector: string) => FakeElement | null
  } = {}
): FakeElement {
  return {
    textContent: text,
    innerText: text,
    hidden: options.hidden,
    style: { display: options.display, visibility: options.visibility },
    getAttribute: () => null,
    querySelector: options.querySelector ?? (() => null)
  }
}

function fakeDocument(map: Record<string, FakeElement[]>) {
  return {
    body: { innerText: '' },
    querySelectorAll: (selector: string) => map[selector] ?? [],
    querySelector: (selector: string) => map[selector]?.[0] ?? null
  }
}
import {
  chargeDailyUsage,
  cooldownRemainingMs,
  createState,
  globalStatePath,
  isProcessed,
  loadGlobalState,
  loadState,
  markProcessed,
  markRisk,
  remainingQuota,
  resolveCrawlState,
  saveState,
  statePath
} from '../../scripts/lib/boss-crawl/state'

describe('BOSS 采集器', () => {
  it('识别风险提示文本', () => {
    expect(hasRiskSignal('当前访问频繁，请稍后再试')).toBe(true)
    expect(hasRiskSignal('前端工程师 25-40K')).toBe(false)
  })

  it('按安全验证、登录、空结果、改版分类页面状态', () => {
    expect(classifyPageState({
      url: 'https://www.zhipin.com/web/user/safety-check?_security_check=1',
      text: ''
    }).kind).toBe('risk')
    expect(classifyPageState({
      url: 'https://www.zhipin.com/passport/login?callback=abc',
      text: ''
    }).kind).toBe('login')
    expect(classifyPageState({ status: 429, text: '' }).kind).toBe('risk')
    expect(classifyPageState({ code: 37, text: '' }).kind).toBe('risk')
    expect(classifyPageState({ text: '没有找到相关职位', cardCount: 0 }).kind).toBe('empty')
    expect(classifyPageState({
      url: 'https://www.zhipin.com/web/geek/jobs',
      text: '页面加载完成',
      cardCount: 0
    }).kind).toBe('changed')
    expect(classifyPageState({ text: '前端工程师 25-40K', cardCount: 5 })).toEqual({ kind: 'ok', reason: null })
  })

  it('节流加入抖动且保持上下界', () => {
    expect(jitteredDelay(2000, () => 0)).toBe(1700)
    expect(jitteredDelay(2000, () => 1)).toBe(2500)
    expect(jitteredDelay(2000, () => 0.5)).toBe(2100)
  })

  it('风险停止后写入冷却并持久化', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-crawl-risk-'))
    try {
      const path = statePath(dir, '前端工程师', '上海')
      const now = new Date('2026-12-23T10:00:00.000Z')
      const state = createState('前端工程师', '上海', 10, 30)
      markRisk(state, 'RISK_DETECTED', '检测到安全验证', now)
      expect(cooldownRemainingMs(state, now)).toBe(1_800_000)
      expect(cooldownRemainingMs(state, new Date(now.getTime() + 31 * 60 * 1000))).toBe(0)
      saveState(path, state)
      const loaded = loadState(path)
      expect(loaded?.cooldownUntil).toBe('2026-12-23T10:30:00.000Z')
      expect(loaded?.lastRisk?.code).toBe('RISK_DETECTED')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('生成统一成功与错误信封', () => {
    const success = buildEnvelope({
      ok: true,
      command: 'crawl:boss',
      driver: 'playwright',
      data: { collected: 2 },
      extra: { pagination: { page: 1 } }
    })
    expect(success).toMatchObject({
      ok: true,
      schema_version: '1.0',
      command: 'crawl:boss',
      driver: 'playwright',
      data: { collected: 2 },
      error: null,
      hints: { next_actions: [], operator_actions: [] },
      pagination: { page: 1 }
    })
    const failure = buildEnvelope({
      ok: false,
      command: 'crawl:boss',
      driver: 'vagent-bridge',
      error: { code: 'RISK_DETECTED', message: '请手动处理验证', details: { reason: 'risk_url' } },
      hints: { next_actions: ['手动处理后重试'], operator_actions: ['不要绕过风控'] }
    })
    expect(failure).toMatchObject({
      ok: false,
      schema_version: '1.0',
      driver: 'vagent-bridge',
      data: {},
      error: { code: 'RISK_DETECTED', message: '请手动处理验证', details: { reason: 'risk_url' } },
      hints: { next_actions: ['手动处理后重试'], operator_actions: ['不要绕过风控'] }
    })
  })

  it('从可见文本提取新鲜度且不伪造发布日期', () => {
    const card = withFreshness({
      href: 'https://www.zhipin.com/job_detail/abc.html',
      title: '前端工程师',
      company: '星环科技',
      city: '上海',
      salary: '25-40K',
      rawText: '前端工程师\n25-40K\n最新\n刚刚活跃'
    })
    expect(card.publishStatus).toBe('new')
    expect(card.postedAt).toBeNull()
    expect(card.hrActiveLabel).toBe('刚刚活跃')
  })

  it('详情新鲜度只读取目标岗位状态与招聘者区域', async () => {
    const elements: Record<string, { textContent: string }> = {
      '.job-title': { textContent: '前端工程师' },
      '.company-name': { textContent: '星环科技' },
      '.job-address': { textContent: '上海' },
      '.salary': { textContent: '25-40K' },
      '.job-experience': { textContent: '3-5年' },
      '.job-degree': { textContent: '本科' },
      '.job-detail': { textContent: '负责前端架构与组件建设，熟悉 React 与 TypeScript。' },
      '.job-status': { textContent: '招聘中' },
      '.job-boss-info': { textContent: '3日内活跃' }
    }
    const originalDocument = (globalThis as { document?: unknown }).document
    ;(globalThis as { document?: unknown }).document = {
      body: { innerText: '在线简历\n推荐职位\n最新\n在线' },
      querySelector: (selector: string) => elements[selector.trim()] ?? null
    }
    try {
      const page = { evaluate: async (fn: (arg?: unknown) => unknown, arg?: unknown) => fn(arg) }
      const detail = await extractJobDetail(page as never)
      expect(detail.publishStatus).toBe('recruiting')
      expect(detail.hrActiveLabel).toBe('3日内活跃')
      expect(detail.postedAt).toBeNull()
    } finally {
      ;(globalThis as { document?: unknown }).document = originalDocument
    }
  })

  it('详情缺少目标元数据时不从导航或推荐职位污染新鲜度', async () => {
    const elements: Record<string, { textContent: string }> = {
      '.job-title': { textContent: '前端工程师' },
      '.company-name': { textContent: '星环科技' },
      '.job-detail': { textContent: '负责前端架构与组件建设，熟悉 React 与 TypeScript。' }
    }
    const originalDocument = (globalThis as { document?: unknown }).document
    ;(globalThis as { document?: unknown }).document = {
      body: { innerText: '在线简历\n推荐职位\n最新\n在线' },
      querySelector: (selector: string) => elements[selector.trim()] ?? null
    }
    try {
      const page = { evaluate: async (fn: (arg?: unknown) => unknown, arg?: unknown) => fn(arg) }
      const detail = await extractJobDetail(page as never)
      expect(detail.publishStatus).toBe('unknown')
      expect(detail.hrActiveLabel).toBeNull()
    } finally {
      ;(globalThis as { document?: unknown }).document = originalDocument
    }
  })

  it('详情提取分类技能与福利标签、过滤噪声并归一化超长/重复标签', async () => {
    const longTag = `React${'超长标签'.repeat(20)}`
    const doc = fakeDocument({
      '.job-tags .tag-all span': [
        fakeElement('React'),
        fakeElement('TypeScript'),
        fakeElement('五险一金'),
        fakeElement('带薪年假'),
        fakeElement('竞争力分析'),
        fakeElement('职位描述')
      ],
      '.job-keyword-list span': [
        fakeElement(' react '),
        fakeElement('五险一金'),
        fakeElement(longTag),
        fakeElement(longTag)
      ]
    })
    const originalDocument = (globalThis as { document?: unknown }).document
    ;(globalThis as { document?: unknown }).document = doc
    try {
      const page = { evaluate: async (fn: (arg?: unknown) => unknown, arg?: unknown) => fn(arg) }
      const detail = await extractJobDetail(page as never)
      expect(detail.skills).toContain('React')
      expect(detail.skills).toContain('TypeScript')
      expect(detail.skills).toContain('react')
      expect(detail.skills.filter((tag) => tag.toLowerCase() === 'react')).toHaveLength(2)
      expect(detail.skills).toContain(longTag.slice(0, 40))
      expect(detail.skills.filter((tag) => tag === longTag.slice(0, 40))).toHaveLength(1)
      expect(detail.benefits).toEqual(['五险一金', '带薪年假'])
      expect(detail.skills).not.toContain('竞争力分析')
      expect(detail.skills).not.toContain('职位描述')
      expect(detail.benefits).not.toContain('竞争力分析')
    } finally {
      ;(globalThis as { document?: unknown }).document = originalDocument
    }
  })

  it('多个 .job-sec 时只取含职位描述的主体并截断竞争力分析与安全提示', async () => {
    const otherSection = fakeElement(`任职要求\n${'负责其他模块与协作。'.repeat(30)}`)
    const mainSection = fakeElement(
      '职位描述\n负责前端架构与组件建设，熟悉 React 与 TypeScript。\n竞争力分析\n候选人竞争力一般\nBOSS安全提示\n请勿向招聘方支付费用'
    )
    const doc = fakeDocument({
      '.job-title': [fakeElement('前端工程师')],
      '.company-name': [fakeElement('星环科技')],
      '.job-sec': [otherSection, mainSection],
      '.job-detail-section': [fakeElement('公司介绍\n星环科技专注基础软件')]
    })
    const originalDocument = (globalThis as { document?: unknown }).document
    ;(globalThis as { document?: unknown }).document = doc
    try {
      const page = { evaluate: async (fn: (arg?: unknown) => unknown, arg?: unknown) => fn(arg) }
      const detail = await extractJobDetail(page as never)
      expect(detail.description).toContain('负责前端架构与组件建设')
      expect(detail.description).not.toContain('职位描述')
      expect(detail.description).not.toContain('任职要求')
      expect(detail.description).not.toContain('竞争力分析')
      expect(detail.description).not.toContain('候选人竞争力一般')
      expect(detail.description).not.toContain('BOSS安全提示')
      expect(detail.description).not.toContain('请勿向招聘方支付费用')
    } finally {
      ;(globalThis as { document?: unknown }).document = originalDocument
    }
  })

  it('JD 正文内联出现安全提示不截断，真实页脚行仍被剔除', async () => {
    const mainSection = fakeElement(
      '职位描述\n负责前端架构，工作期间请注意安全提示并按时交付。\n后续要求仍需保留。\n竞争力分析\n候选人竞争力一般\nBOSS 安全提示\n请勿向招聘方支付费用'
    )
    const doc = fakeDocument({
      '.job-title': [fakeElement('前端工程师')],
      '.company-name': [fakeElement('星环科技')],
      '.job-sec': [mainSection]
    })
    const originalDocument = (globalThis as { document?: unknown }).document
    ;(globalThis as { document?: unknown }).document = doc
    try {
      const page = { evaluate: async (fn: (arg?: unknown) => unknown, arg?: unknown) => fn(arg) }
      const detail = await extractJobDetail(page as never)
      expect(detail.description).toMatch(/^负责前端架构/)
      expect(detail.description).toContain('工作期间请注意安全提示并按时交付。')
      expect(detail.description).toContain('后续要求仍需保留。')
      expect(detail.description).not.toContain('竞争力分析')
      expect(detail.description).not.toContain('候选人竞争力一般')
      expect(detail.description).not.toContain('BOSS 安全提示')
      expect(detail.description).not.toContain('请勿向招聘方支付费用')
    } finally {
      ;(globalThis as { document?: unknown }).document = originalDocument
    }
  })

  it('跳过包含子 span 的包装标签节点，避免拼接重复标签', async () => {
    const wrapper = fakeElement('ReactTypeScript', {
      querySelector: (selector) => selector === 'span' ? fakeElement('React') : null
    })
    const doc = fakeDocument({
      '.job-keyword-list span': [fakeElement('React'), fakeElement('TypeScript')],
      '.job-keyword-list li': [wrapper]
    })
    const originalDocument = (globalThis as { document?: unknown }).document
    ;(globalThis as { document?: unknown }).document = doc
    try {
      const page = { evaluate: async (fn: (arg?: unknown) => unknown, arg?: unknown) => fn(arg) }
      const detail = await extractJobDetail(page as never)
      expect(detail.skills).toEqual(['React', 'TypeScript'])
      expect(detail.skills).not.toContain('ReactTypeScript')
    } finally {
      ;(globalThis as { document?: unknown }).document = originalDocument
    }
  })

  it('详情从可见节点读取招聘者，缺失时返回空字符串', async () => {
    const docWithRecruiter = fakeDocument({
      '.job-title': [fakeElement('前端工程师')],
      '.company-name': [fakeElement('星环科技')],
      '.job-boss-info .boss-name': [fakeElement('王女士')],
      '.job-boss-info .boss-title': [fakeElement('招聘经理')],
      '.job-boss-info': [fakeElement('王女士\n招聘经理\n3日内活跃')]
    })
    const docWithoutRecruiter = fakeDocument({
      '.job-title': [fakeElement('前端工程师')],
      '.company-name': [fakeElement('星环科技')],
      '.boss-name': [fakeElement('隐藏姓名', { hidden: true })],
      '.boss-title': [fakeElement('隐藏职位', { visibility: 'hidden' })]
    })
    const originalDocument = (globalThis as { document?: unknown }).document
    const page = { evaluate: async (fn: (arg?: unknown) => unknown, arg?: unknown) => fn(arg) }
    try {
      ;(globalThis as { document?: unknown }).document = docWithRecruiter
      const withRecruiter = await extractJobDetail(page as never)
      expect(withRecruiter.recruiterName).toBe('王女士')
      expect(withRecruiter.recruiterTitle).toBe('招聘经理')

      ;(globalThis as { document?: unknown }).document = docWithoutRecruiter
      const withoutRecruiter = await extractJobDetail(page as never)
      expect(withoutRecruiter.recruiterName).toBe('')
      expect(withoutRecruiter.recruiterTitle).toBe('')
      expect(withoutRecruiter.skills).toEqual([])
      expect(withoutRecruiter.benefits).toEqual([])
    } finally {
      ;(globalThis as { document?: unknown }).document = originalDocument
    }
  })

  it('不把在线简历误识别为 HR 在线', () => {
    expect(parseHrActiveLabel('在线简历')).toBeNull()
    expect(parseHrActiveLabel('在线')).toBe('在线')
    expect(parseFreshnessParts({ statusText: '招聘中', hrText: '3日内活跃' })).toEqual({
      publishStatus: 'recruiting',
      postedAt: null,
      hrActiveLabel: '3日内活跃'
    })
  })

  it('拒绝字段不足的详情', () => {
    expect(isDetailUsable({
      title: '前端工程师',
      company: '星环科技',
      city: '上海',
      salary: '25-40K',
      experience: '3-5年',
      degree: '本科',
      description: '负责前端架构与组件建设，熟悉 React 与 TypeScript。',
      skills: ['React', 'TypeScript'],
      benefits: ['五险一金'],
      recruiterName: '王女士',
      recruiterTitle: '招聘经理',
      publishStatus: 'unknown',
      postedAt: null,
      hrActiveLabel: null
    })).toBe(true)
    expect(isDetailUsable({
      title: '', company: '', city: '', salary: '', experience: '', degree: '', description: '短',
      skills: [],
      benefits: [],
      recruiterName: '',
      recruiterTitle: '',
      publishStatus: 'unknown',
      postedAt: null,
      hrActiveLabel: null
    })).toBe(false)
  })

  it('保存并恢复断点状态与每日配额', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-crawl-'))
    try {
      const path = statePath(dir, '前端工程师', '上海')
      const state = createState('前端工程师', '上海', 10, 30)
      chargeDailyUsage(state, 2)
      markProcessed(state, ['a', 'b'])
      saveState(path, state)

      const loaded = loadState(path)
      expect(loaded).not.toBeNull()
      expect(loaded?.processedKeys).toEqual(['a', 'b'])
      expect(isProcessed(loaded!, 'a')).toBe(true)
      expect(loaded?.daily.count).toBe(2)
      expect(remainingQuota(loaded!, 30)).toBe(28)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('markProcessed 只记录已处理键，不重复累加每日配额', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-crawl-processed-'))
    try {
      const path = statePath(dir, '前端工程师', '上海')
      const state = createState('前端工程师', '上海', 10, 30)
      chargeDailyUsage(state, 2)
      markProcessed(state, ['a', 'b'])
      expect(state.daily.count).toBe(2)
      markProcessed(state, ['b', 'c'])
      expect(state.daily.count).toBe(2)
      expect(state.processedKeys).toEqual(['a', 'b', 'c'])
      saveState(path, state)
      expect(loadState(path)?.daily.count).toBe(2)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('重启后保留当日已用配额，并区分续跑与重置进度', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-crawl-restart-'))
    try {
      const path = statePath(dir, '前端工程师', '上海')
      const state = createState('前端工程师', '上海', 10, 30)
      chargeDailyUsage(state, 5)
      markProcessed(state, ['a', 'b', 'c', 'd', 'e'])
      saveState(path, state)

      const restarted = resolveCrawlState({
        stateFile: path,
        keyword: '前端工程师',
        city: '上海',
        limit: 10,
        dailyLimit: 30,
        resume: false
      })
      expect(restarted.state.daily.count).toBe(5)
      expect(remainingQuota(restarted.state, 30)).toBe(25)
      expect(restarted.state.processedKeys).toEqual([])
      expect(restarted.state.pageCursor).toBe(1)

      const resumed = resolveCrawlState({
        stateFile: path,
        keyword: '前端工程师',
        city: '上海',
        limit: 10,
        dailyLimit: 30,
        resume: true
      })
      expect(resumed.state.daily.count).toBe(5)
      expect(resumed.state.processedKeys).toEqual(['a', 'b', 'c', 'd', 'e'])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('切换关键词或城市仍共享当日配额与全局风控冷却，但进度独立', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-crawl-global-'))
    try {
      const now = new Date()
      const firstPath = statePath(dir, '前端工程师', '上海')
      const secondPath = statePath(dir, '后端工程师', '北京')
      expect(secondPath).not.toBe(firstPath)

      const first = createState('前端工程师', '上海', 10, 30)
      chargeDailyUsage(first, 4, now)
      markProcessed(first, ['a', 'b', 'c', 'd'])
      markRisk(first, 'RISK_DETECTED', '检测到安全验证', now)
      saveState(firstPath, first, now)

      const other = resolveCrawlState({
        stateFile: secondPath,
        keyword: '后端工程师',
        city: '北京',
        limit: 10,
        dailyLimit: 30,
        resume: false,
        now: new Date(now.getTime() + 60_000)
      })
      expect(other.cooldownMs).toBeGreaterThan(0)
      expect(other.state.cooldownUntil).toBe(new Date(now.getTime() + 30 * 60 * 1000).toISOString())
      expect(other.state.daily.count).toBe(4)
      expect(remainingQuota(other.state, 30)).toBe(26)
      expect(other.state.processedKeys).toEqual([])
      expect(other.state.keyword).toBe('后端工程师')
      expect(other.state.city).toBe('北京')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('跨日期后全局每日配额自动归零（直接落盘昨日全局账本）', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-crawl-rollover-'))
    try {
      const globalPath = globalStatePath(dir)
      writeFileSync(globalPath, JSON.stringify({
        daily: { date: '2026-12-23', count: 9 },
        cooldownUntil: null,
        lastRisk: null,
        updatedAt: '2026-12-23T10:00:00.000Z'
      }, null, 2), 'utf8')

      const path = statePath(dir, '前端工程师', '上海')
      const resolved = resolveCrawlState({
        stateFile: path,
        keyword: '前端工程师',
        city: '上海',
        limit: 10,
        dailyLimit: 30,
        resume: false,
        now: new Date('2026-12-24T10:00:00.000Z')
      })
      expect(resolved.state.daily).toEqual({ date: '2026-12-24', count: 0 })
      expect(remainingQuota(resolved.state, 30)).toBe(30)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('无全局账本时从旧版查询状态迁移当日用量与风控冷却到其他查询', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-crawl-legacy-migrate-'))
    try {
      const now = new Date('2026-12-24T10:00:00.000Z')
      const today = '2026-12-24'
      const legacyPath = statePath(dir, '前端工程师', '上海')
      const legacy = createState('前端工程师', '上海', 10, 30)
      legacy.daily = { date: today, count: 29 }
      markRisk(legacy, 'RISK_DETECTED', '检测到安全验证', now)
      writeFileSync(legacyPath, JSON.stringify(legacy, null, 2), 'utf8')

      const pathB = statePath(dir, '后端工程师', '北京')
      const resolved = resolveCrawlState({
        stateFile: pathB,
        keyword: '后端工程师',
        city: '北京',
        limit: 10,
        dailyLimit: 30,
        resume: false,
        now: new Date(now.getTime() + 60_000)
      })
      expect(resolved.cooldownMs).toBeGreaterThan(0)
      expect(resolved.state.daily).toEqual({ date: today, count: 29 })
      expect(remainingQuota(resolved.state, 30)).toBe(1)
      expect(resolved.state.cooldownUntil).toBe(new Date(now.getTime() + 30 * 60 * 1000).toISOString())
      expect(resolved.state.lastRisk?.code).toBe('RISK_DETECTED')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('旧版多文件按当日累加并保留最强冷却与最新风险，忽略其他日期、损坏与非状态文件', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-crawl-legacy-multi-'))
    try {
      const now = new Date('2026-12-24T12:00:00.000Z')
      const today = '2026-12-24'
      const legacyA = createState('前端工程师', '上海', 10, 30)
      legacyA.daily = { date: today, count: 8 }
      legacyA.cooldownUntil = '2026-12-24T12:05:00.000Z'
      legacyA.lastRisk = { code: 'RISK_A', message: '较早风险', at: '2026-12-24T11:00:00.000Z' }
      writeFileSync(statePath(dir, '前端工程师', '上海'), JSON.stringify(legacyA), 'utf8')

      const legacyB = createState('后端工程师', '北京', 10, 30)
      legacyB.daily = { date: today, count: 7 }
      legacyB.cooldownUntil = '2026-12-24T13:00:00.000Z'
      legacyB.lastRisk = { code: 'RISK_B', message: '较新风险', at: '2026-12-24T11:30:00.000Z' }
      writeFileSync(statePath(dir, '后端工程师', '北京'), JSON.stringify(legacyB), 'utf8')

      const oldDay = createState('测试工程师', '深圳', 10, 30)
      oldDay.daily = { date: '2026-12-23', count: 20 }
      oldDay.cooldownUntil = '2026-12-24T12:10:00.000Z'
      writeFileSync(statePath(dir, '测试工程师', '深圳'), JSON.stringify(oldDay), 'utf8')

      writeFileSync(join(dir, 'boss-crawl-aaaaaaaaaaaa.json'), '{broken json', 'utf8')
      writeFileSync(join(dir, 'boss-crawl-notes.json'), JSON.stringify({ daily: { date: today, count: 99 } }), 'utf8')

      const pathC = statePath(dir, '产品经理', '杭州')
      const resolved = resolveCrawlState({
        stateFile: pathC,
        keyword: '产品经理',
        city: '杭州',
        limit: 10,
        dailyLimit: 30,
        resume: false,
        now
      })
      expect(resolved.state.daily).toEqual({ date: today, count: 15 })
      expect(remainingQuota(resolved.state, 30)).toBe(15)
      expect(resolved.state.cooldownUntil).toBe('2026-12-24T13:00:00.000Z')
      expect(resolved.state.lastRisk).toMatchObject({ code: 'RISK_B', message: '较新风险' })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('全局账本写入失败时不推进查询文件，重启不能跳过未完成扣减的接受路径', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-crawl-global-fail-'))
    try {
      const now = new Date()
      const path = statePath(dir, '前端工程师', '上海')
      const state = createState('前端工程师', '上海', 10, 30)
      chargeDailyUsage(state, 29, now)
      saveState(path, state, now)
      expect(loadGlobalState(globalStatePath(dir), now)?.daily.count).toBe(29)

      mkdirSync(`${globalStatePath(dir)}.tmp`)
      chargeDailyUsage(state, 1, now)
      expect(() => saveState(path, state, now)).toThrow()

      expect(loadGlobalState(globalStatePath(dir), now)?.daily.count).toBe(29)
      expect(loadState(path, now)?.daily.count).toBe(29)
      const resolved = resolveCrawlState({
        stateFile: path,
        keyword: '前端工程师',
        city: '上海',
        limit: 10,
        dailyLimit: 30,
        resume: false,
        now
      })
      expect(resolved.state.daily.count).toBe(29)
      expect(remainingQuota(resolved.state, 30)).toBe(1)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('查询状态写入失败时全局账本仍保留已扣配额，重启后配额不回退', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-crawl-query-fail-'))
    try {
      const now = new Date()
      const path = statePath(dir, '前端工程师', '上海')
      const state = createState('前端工程师', '上海', 10, 30)
      chargeDailyUsage(state, 29, now)
      saveState(path, state, now)

      mkdirSync(`${path}.tmp`)
      chargeDailyUsage(state, 1, now)
      expect(() => saveState(path, state, now)).toThrow()

      expect(loadGlobalState(globalStatePath(dir), now)?.daily.count).toBe(30)
      expect(loadState(path, now)?.daily.count).toBe(29)
      const resolved = resolveCrawlState({
        stateFile: path,
        keyword: '前端工程师',
        city: '上海',
        limit: 10,
        dailyLimit: 30,
        resume: false,
        now
      })
      expect(resolved.state.daily.count).toBe(30)
      expect(remainingQuota(resolved.state, 30)).toBe(0)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('旧版扫描忽略匹配文件名但不符合状态结构的 JSON 对象', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-crawl-legacy-invalid-'))
    try {
      const now = new Date('2026-12-24T12:00:00.000Z')
      const today = '2026-12-24'
      writeFileSync(join(dir, 'boss-crawl-cccccccccccc.json'), JSON.stringify({
        note: 'not a crawl state',
        daily: { date: today, count: 30 },
        cooldownUntil: '2026-12-24T13:00:00.000Z'
      }), 'utf8')

      const path = statePath(dir, '前端工程师', '上海')
      const resolved = resolveCrawlState({
        stateFile: path,
        keyword: '前端工程师',
        city: '上海',
        limit: 10,
        dailyLimit: 30,
        resume: false,
        now
      })
      expect(resolved.cooldownMs).toBe(0)
      expect(resolved.state.cooldownUntil).toBeNull()
      expect(resolved.state.daily).toEqual({ date: today, count: 0 })
      expect(remainingQuota(resolved.state, 30)).toBe(30)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('全局账本存在时权威覆盖旧版查询文件', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-crawl-global-authoritative-'))
    try {
      const now = new Date('2026-12-24T10:00:00.000Z')
      const today = '2026-12-24'
      const legacy = createState('前端工程师', '上海', 10, 30)
      legacy.daily = { date: today, count: 29 }
      markRisk(legacy, 'RISK_DETECTED', '旧版风险', now)
      writeFileSync(statePath(dir, '前端工程师', '上海'), JSON.stringify(legacy), 'utf8')
      writeFileSync(globalStatePath(dir), JSON.stringify({
        daily: { date: today, count: 2 },
        cooldownUntil: null,
        lastRisk: null,
        updatedAt: now.toISOString()
      }), 'utf8')

      const pathB = statePath(dir, '后端工程师', '北京')
      const resolved = resolveCrawlState({
        stateFile: pathB,
        keyword: '后端工程师',
        city: '北京',
        limit: 10,
        dailyLimit: 30,
        resume: false,
        now: new Date(now.getTime() + 60_000)
      })
      expect(resolved.cooldownMs).toBe(0)
      expect(resolved.state.cooldownUntil).toBeNull()
      expect(resolved.state.lastRisk).toBeNull()
      expect(resolved.state.daily).toEqual({ date: today, count: 2 })
      expect(remainingQuota(resolved.state, 30)).toBe(28)

      saveState(pathB, resolved.state, now)
      const again = resolveCrawlState({
        stateFile: pathB,
        keyword: '后端工程师',
        city: '北京',
        limit: 10,
        dailyLimit: 30,
        resume: false,
        now
      })
      expect(again.state.daily.count).toBe(2)
      expect(again.cooldownMs).toBe(0)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
