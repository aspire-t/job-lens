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

  const getComputed = (node: Element): CSSStyleDeclaration | null => {
    try {
      if (doc.defaultView && typeof doc.defaultView.getComputedStyle === 'function') {
        return doc.defaultView.getComputedStyle(node) || null
      }
    } catch {
      // ignore fake nodes or detached globals
    }
    try {
      const ownerView = (node as unknown as { ownerDocument?: Document | null }).ownerDocument?.defaultView
      if (ownerView && typeof ownerView.getComputedStyle === 'function') {
        return ownerView.getComputedStyle(node) || null
      }
    } catch {
      // ignore inaccessible ownerDocument
    }
    return null
  }

  const isZeroOpacity = (value: string | null | undefined): boolean => {
    if (!value) return false
    const parsed = Number(String(value).trim())
    return Number.isFinite(parsed) && parsed <= 0
  }

  const styleValue = (style: CSSStyleDeclaration | null | undefined, prop: string): string => {
    if (!style) return ''
    try {
      if (typeof style.getPropertyValue === 'function') {
        const value = style.getPropertyValue(prop)
        if (value) return String(value)
      }
    } catch {
      // ignore fake style objects
    }
    const camel = prop.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())
    try {
      const direct = (style as unknown as Record<string, unknown>)[camel]
      if (direct !== null && direct !== undefined) return String(direct)
    } catch {
      // ignore inaccessible style property
    }
    try {
      const raw = (style as unknown as Record<string, unknown>)[prop]
      if (raw !== null && raw !== undefined) return String(raw)
    } catch {
      // ignore inaccessible style property
    }
    return ''
  }

  const isElementHidden = (el: Element): boolean => {
    const html = el as HTMLElement
    if (html.hidden) return true
    try {
      if (typeof el.getAttribute === 'function') {
        if (el.getAttribute('hidden') !== null) return true
        if (el.getAttribute('aria-hidden') === 'true') return true
      }
    } catch {
      // ignore fake nodes without getAttribute
    }
    const style = html.style
    if (style) {
      if (style.display === 'none') return true
      if (style.visibility === 'hidden' || style.visibility === 'collapse') return true
      if (isZeroOpacity(style.opacity)) return true
      if (styleValue(style, 'content-visibility').trim().toLowerCase() === 'hidden') return true
    }
    const computed = getComputed(el)
    if (computed) {
      if (computed.display === 'none') return true
      if (computed.visibility === 'hidden' || computed.visibility === 'collapse') return true
      if (isZeroOpacity(computed.opacity)) return true
      if (styleValue(computed, 'content-visibility').trim().toLowerCase() === 'hidden') return true
    }
    return false
  }

  const parentOf = (el: Element): Element | null => {
    const candidate = el as unknown as { parentElement?: Element | null; parentNode?: Node | null }
    if (candidate.parentElement) return candidate.parentElement
    const parentNode = candidate.parentNode
    const nodeType = (parentNode as unknown as { nodeType?: number } | null)?.nodeType
    return parentNode && nodeType === 1 ? parentNode as unknown as Element : null
  }

  const isDetailsOpen = (details: Element): boolean => {
    const candidate = details as unknown as { open?: unknown; hasAttribute?: (name: string) => boolean }
    try {
      if (typeof candidate.open === 'boolean') return candidate.open
      if (typeof candidate.hasAttribute === 'function') return candidate.hasAttribute('open')
    } catch {
      // ignore fake nodes
    }
    return false
  }

  const firstSummaryChild = (details: Element): Element | null => {
    const candidate = details as unknown as { children?: ArrayLike<Element>; childNodes?: ArrayLike<Node> }
    try {
      const children = candidate.children ?? candidate.childNodes
      if (children) {
        for (let index = 0; index < children.length; index += 1) {
          const child = children[index] as unknown as { nodeType?: number; tagName?: string }
          if (child && child.nodeType === 1 && String(child.tagName || '').toUpperCase() === 'SUMMARY') {
            return child as unknown as Element
          }
        }
      }
    } catch {
      // ignore fake nodes
    }
    return null
  }

  const isWithinNode = (el: Element, ancestor: Element): boolean => {
    const seen = new Set<Element>()
    let current: Element | null = el
    while (current && !seen.has(current)) {
      seen.add(current)
      if (current === ancestor) return true
      current = parentOf(current)
    }
    return false
  }

  const isHiddenByClosedDetails = (el: Element): boolean => {
    const seen = new Set<Element>()
    let current: Element | null = el
    while (current && !seen.has(current)) {
      seen.add(current)
      const parent = parentOf(current)
      if (parent && (parent.tagName || '').toUpperCase() === 'DETAILS' && !isDetailsOpen(parent)) {
        const summary = firstSummaryChild(parent)
        if (!summary || !isWithinNode(el, summary)) return true
      }
      current = parent
    }
    return false
  }

  const isVisible = (el: Element | null): boolean => {
    if (!el) return false
    const seen = new Set<Element>()
    let current: Element | null = el
    while (current && !seen.has(current)) {
      seen.add(current)
      if (isElementHidden(current)) return false
      if (isHiddenByClosedDetails(current)) return false
      current = parentOf(current)
    }
    return true
  }

  const BLOCK_TAGS = new Set([
    'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DIV', 'DL', 'DT', 'DD', 'FIELDSET',
    'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
    'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'TR',
    'TD', 'TH', 'UL'
  ])

  const isRealNode = (el: Element): boolean => {
    const candidate = el as unknown as { nodeType?: number; childNodes?: unknown }
    return candidate.nodeType === 1 && typeof candidate.childNodes !== 'undefined'
  }

  const collectVisibleText = (node: Node, parts: string[]) => {
    if (node.nodeType === 3) {
      const value = node.nodeValue ?? ''
      if (value) parts.push(value)
      return
    }
    if (node.nodeType !== 1) return
    const element = node as Element
    if (!isVisible(element)) return
    const tag = (element.tagName || '').toUpperCase()
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEMPLATE') return
    if (tag === 'BR') {
      parts.push('\n')
      return
    }
    const display = getComputed(element)?.display ?? ''
    const isBlock = BLOCK_TAGS.has(tag) ||
      /^(block|flex|grid|list-item|table|table-row|table-cell|flow-root)$/.test(display)
    if (isBlock) parts.push('\n')
    if (tag === 'DETAILS' && !isDetailsOpen(element)) {
      const summary = firstSummaryChild(element)
      if (summary) collectVisibleText(summary, parts)
    } else {
      const children = element.childNodes
      if (children) {
        for (let index = 0; index < children.length; index += 1) {
          collectVisibleText(children[index], parts)
        }
      }
    }
    if (isBlock) parts.push('\n')
  }

  const textOf = (el: Element | null): string => {
    if (!el) return ''
    if (isRealNode(el)) {
      const parts: string[] = []
      collectVisibleText(el, parts)
      return parts.join('')
        .replace(/\u00a0/g, ' ')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n[ \t]+/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    }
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
    description = cleanDescription(textOf(doc.body as unknown as Element).slice(0, 8000))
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
