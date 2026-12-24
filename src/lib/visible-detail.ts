export type VisibleDetailFields = {
  description: string
  skills: string[]
  benefits: string[]
  recruiterName: string
  recruiterTitle: string
}

// 该函数也会被 Playwright 通过 page.evaluate(fn) 序列化到页面上下文执行，
// 因此必须自包含：只能使用浏览器 DOM 全局与参数，不能引用模块级变量或函数。
export function extractVisibleDetailData(doc: Document = document): VisibleDetailFields {
  const NOISE_LABELS = new Set([
    '竞争力分析',
    'BOSS安全提示',
    'BOSS 安全提示',
    '安全提示',
    '求职安全提示',
    '举报',
    '收藏',
    '分享',
    '查看更多',
    '查看更多信息',
    '展开',
    '收起',
    '职位描述',
    '招聘者',
    '公司信息',
    '工商信息',
    '立即沟通',
    '继续沟通'
  ])
  const BENEFIT_PATTERN = /五险一金|六险一金|七险一金|六险|七险|公积金|年终奖|绩效奖金|奖金|带薪年假|带薪病假|带薪休假|年假|定期体检|年度体检|健康体检|体检|节日福利|福利|加班补助|餐补|餐饮补贴|交通补助|通讯补贴|话补|车补|房补|住房补贴|补贴|补助|股票期权|期权|弹性工作|免费班车|班车|零食下午茶|下午茶|员工旅游|年度旅游|旅游|团建|补充医疗|商业保险|保险|全勤奖|包吃|包住|住宿|双休|周末双休|大小周|生日福利|工龄奖|\d+薪|晋升空间|培训机会/
  const NAME_SELECTORS = [
    '.job-boss-info .boss-name',
    '.job-boss-info .name',
    '.boss-info .boss-name',
    '.boss-info .name',
    '.job-detail-boss .boss-name',
    '.job-boss-name',
    '.boss-name',
    '[class*="boss-name"]',
    '[class*="bossName"]',
    '[class*="recruiter-name"]',
    '[class*="recruiterName"]',
    '[class*="job-boss"] [class*="name"]'
  ]
  const TITLE_SELECTORS = [
    '.job-boss-info .boss-title',
    '.job-boss-info .job-title',
    '.job-boss-info .title',
    '.boss-info .boss-title',
    '.boss-info .title',
    '.job-detail-boss .boss-title',
    '.job-detail-boss .title',
    '.job-boss-title',
    '.boss-title',
    '[class*="boss-title"]',
    '[class*="bossTitle"]',
    '[class*="recruiter-title"]',
    '[class*="recruiterTitle"]',
    '[class*="job-boss"] [class*="title"]'
  ]

  const isVisible = (el: Element | null): boolean => {
    if (!el) return false
    const html = el as HTMLElement
    if (html.hidden) return false
    try {
      if (typeof el.getAttribute === 'function') {
        if (el.getAttribute('hidden') !== null) return false
        if (el.getAttribute('aria-hidden') === 'true') return false
      }
    } catch {
      // ignore fake nodes without getAttribute
    }
    const style = html.style
    if (style) {
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false
    }
    return true
  }

  const textOf = (el: Element | null): string => {
    if (!el) return ''
    const html = el as HTMLElement
    const raw = typeof html.innerText === 'string' ? html.innerText : (el.textContent ?? '')
    return raw.replace(/\u00a0/g, ' ').trim()
  }

  const queryAll = (selector: string): Element[] => {
    try {
      if (typeof doc.querySelectorAll === 'function') {
        return Array.from(doc.querySelectorAll(selector) as ArrayLike<Element>)
      }
    } catch {
      // ignore invalid selector or fake document
    }
    return []
  }

  const uniqueElements = (nodes: Element[]): Element[] => {
    const seen = new Set<Element>()
    const result: Element[] = []
    for (const node of nodes) {
      if (seen.has(node)) continue
      seen.add(node)
      result.push(node)
    }
    return result
  }

  const pickVisible = (selectors: string[]): string => {
    const hasAll = typeof doc.querySelectorAll === 'function'
    for (const selector of selectors) {
      if (hasAll) {
        for (const node of queryAll(selector)) {
          if (!isVisible(node)) continue
          const value = textOf(node)
          if (value) return value
        }
      } else if (typeof doc.querySelector === 'function') {
        const node = doc.querySelector(selector)
        if (node && isVisible(node)) {
          const value = textOf(node)
          if (value) return value
        }
      }
    }
    return ''
  }

  const truncateAtFooter = (value: string): string => {
    const lines = value.replace(/\r\n/g, '\n').split('\n')
    const footerPattern = /^\s*(?:竞争力分析|BOSS\s*安全提示|求职安全提示|安全提示)(?:\s|$|[：:])/i
    const index = lines.findIndex((line) => footerPattern.test(line))
    const kept = index >= 0 ? lines.slice(0, index) : lines
    return kept.join('\n').trim()
  }

  const stripLeadingHeading = (value: string): string => {
    const lines = value.replace(/\r\n/g, '\n').split('\n')
    while (lines.length > 0 && /^职位描述\s*[：:]?$/.test(lines[0].trim())) {
      lines.shift()
    }
    return lines.join('\n').trim()
  }

  const cleanDescription = (value: string): string =>
    stripLeadingHeading(truncateAtFooter(value))

  const sections = uniqueElements([
    ...queryAll('.job-detail-section'),
    ...queryAll('.job-sec')
  ]).filter(isVisible)

  let description = ''
  const mainSections = sections
    .filter((section) => textOf(section).includes('职位描述'))
    .map((section) => cleanDescription(textOf(section)))
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
  if (mainSections.length > 0) description = mainSections[0]
  if (!description) {
    description = cleanDescription(
      pickVisible(['.job-detail', '.job-description', '[class*="job-detail"]', '[class*="job-description"]', 'article'])
    )
  }
  if (!description && doc.body) {
    const body = doc.body as HTMLElement
    const bodyText = typeof body.innerText === 'string' ? body.innerText : (doc.body.textContent ?? '')
    description = cleanDescription(bodyText.trim().slice(0, 8000))
  }

  const cleanTag = (value: string): string => {
    const cleaned = value.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()
    if (!cleaned || NOISE_LABELS.has(cleaned)) return ''
    const truncated = cleaned.slice(0, 40)
    if (!truncated || NOISE_LABELS.has(truncated)) return ''
    return truncated
  }

  const tagNodes = uniqueElements([
    ...queryAll('.job-tags .tag-all span'),
    ...queryAll('.job-keyword-list span'),
    ...queryAll('.job-keyword-list li'),
    ...queryAll('.job-tags span')
  ]).filter(isVisible)

  const skills: string[] = []
  const benefits: string[] = []
  const seenTags = new Set<string>()
  for (const node of tagNodes) {
    if (typeof node.querySelector === 'function' && node.querySelector('span')) continue
    const lines = textOf(node).split(/\r?\n/)
    for (const line of lines) {
      const label = cleanTag(line)
      if (!label || seenTags.has(label)) continue
      seenTags.add(label)
      if (BENEFIT_PATTERN.test(label)) {
        if (benefits.length < 30) benefits.push(label)
      } else if (skills.length < 30) {
        skills.push(label)
      }
    }
  }

  const cleanRecruiter = (value: string): string => {
    const cleaned = value.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()
    if (!cleaned || NOISE_LABELS.has(cleaned)) return ''
    if (/^(?:(?:(?:刚刚|今日|昨日|本周|本月|\d+日内|半年前)活跃)|在线)$/.test(cleaned)) return ''
    const truncated = cleaned.slice(0, 50)
    if (!truncated || NOISE_LABELS.has(truncated)) return ''
    return truncated
  }

  let recruiterName = cleanRecruiter(pickVisible(NAME_SELECTORS))
  let recruiterTitle = cleanRecruiter(pickVisible(TITLE_SELECTORS))
  if (!recruiterName || !recruiterTitle) {
    const bossInfo = pickVisible([
      '.job-boss-info',
      '.boss-info',
      '.job-detail-boss',
      '[class*="boss-info"]',
      '[class*="job-boss"]'
    ])
    if (bossInfo) {
      const lines = bossInfo
        .split(/\r?\n|[·|]/)
        .map((line) => cleanRecruiter(line))
        .filter(Boolean)
      if (!recruiterName && lines.length > 0 && lines[0].length <= 20) recruiterName = lines[0].slice(0, 50)
      if (!recruiterTitle) {
        const candidate = lines.find(
          (line) => line !== recruiterName && /(经理|主管|总监|HR|招聘|专员|顾问|负责人|CEO|CTO|老板)/i.test(line)
        )
        if (candidate) recruiterTitle = candidate.slice(0, 50)
      }
    }
  }

  return {
    description,
    skills,
    benefits,
    recruiterName,
    recruiterTitle
  }
}
