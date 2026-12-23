const RISK_TEXTS = [
  '安全验证', '请输入验证码', '验证码错误', '图形验证码', '滑动验证',
  '滑块验证', '访问频繁', '操作过于频繁', '请稍后再试'
]

const DETAIL_STATUS_SELECTORS = [
  '.job-status', '[class*="job-status"]', '[class*="publish-status"]', '[class*="job-publish"]'
]
const DETAIL_HR_SELECTORS = [
  '.job-boss-info', '.boss-info', '.job-detail-boss',
  '[class*="boss-info"]', '[class*="recruiter"]', '[class*="job-boss"]'
]

type VisibleJob = {
  sourceUrl: string
  title: string
  company: string
  city: string
  salary: string
  description: string
  publishStatus?: 'new' | 'recruiting' | 'unknown'
  postedAt?: string | null
  hrActiveLabel?: string | null
  confirmed: true
}

function parseFreshnessParts(
  statusText: string,
  hrText: string
): Pick<VisibleJob, 'publishStatus' | 'postedAt' | 'hrActiveLabel'> {
  const split = (value: string) => value.split(/\r?\n|；/).map((line) => line.trim()).filter(Boolean)
  const statusLines = split(statusText)
  let publishStatus: 'new' | 'recruiting' | 'unknown' = 'unknown'
  if (statusLines.some((line) => /^(最新|一周内发布|刚刚发布|最新发布)$/.test(line))) publishStatus = 'new'
  else if (statusLines.some((line) => /^(招聘中|超过一周)$/.test(line))) publishStatus = 'recruiting'
  let hrActiveLabel: string | null = null
  for (const line of split(hrText)) {
    const match = line.match(/(?:^|[\s·|])((?:(?:刚刚|今日|昨日|本周|本月|\d+日内|半年前)活跃|在线))(?:$|[\s·|])/)
    if (match) {
      hrActiveLabel = match[1].slice(0, 50)
      break
    }
  }
  return { publishStatus, postedAt: null, hrActiveLabel }
}

function parseVisibleFreshness(text: string) {
  return parseFreshnessParts(text, text)
}

function pick(root: ParentNode, selectors: string[]) {
  for (const selector of selectors) {
    const value = (root.querySelector(selector) as HTMLElement | null)?.textContent?.trim()
    if (value) return value
  }
  return ''
}

function normalize(
  root: ParentNode,
  sourceUrl: string,
  description: string,
  freshness?: Pick<VisibleJob, 'publishStatus' | 'postedAt' | 'hrActiveLabel'>
): VisibleJob | null {
  const title = pick(root, [
    'h1', '.job-title', '[class*="job-title"]', '[class*="job-name"]',
    '[class*="title"]'
  ])
  const company = pick(root, [
    '.company-name', '[class*="company-name"]', '[class*="brand-name"]',
    '[class*="company"]'
  ])
  if (!title || !company) return null
  const city = pick(root, [
    '.job-address', '[class*="job-address"]', '[class*="location"]', '[class*="city"]'
  ]) || '未注明'
  const salary = pick(root, [
    '.salary', '[class*="salary"]', '[class*="job-salary"]'
  ]) || '面议'
  const sourceText = root instanceof Element
    ? (root as HTMLElement).innerText ?? root.textContent ?? ''
    : (root as Document).body?.innerText ?? ''
  return {
    sourceUrl,
    title,
    company,
    city,
    salary,
    description: description.trim() || title,
    ...(freshness ?? parseVisibleFreshness(sourceText || description)),
    confirmed: true
  }
}

function readDetail(): VisibleJob | null {
  const description = pick(document, [
    '.job-detail', '.job-description', '[class*="job-detail"]',
    '[class*="job-description"]', 'article'
  ]) || (document.body?.innerText ?? '').slice(0, 8000)
  const freshness = parseFreshnessParts(
    pick(document, DETAIL_STATUS_SELECTORS),
    pick(document, DETAIL_HR_SELECTORS)
  )
  return normalize(document, location.href, description, freshness)
}

function readCards(): { jobs: VisibleJob[]; skipped: number } {
  const cards = Array.from(document.querySelectorAll(
    'li[class*="job-card"], div[class*="job-card"], .job-card-wrapper, .job-card-box'
  ))
  const seen = new Set<string>()
  const jobs: VisibleJob[] = []
  let skipped = 0
  for (const card of cards) {
    const anchor = card.querySelector('a[href*="job_detail"]') as HTMLAnchorElement | null
    if (!anchor?.href || seen.has(anchor.href)) continue
    seen.add(anchor.href)
    const text = (card as HTMLElement).innerText?.trim() ?? ''
    const job = normalize(card, anchor.href, text)
    if (!job) {
      skipped += 1
      continue
    }
    jobs.push(job)
  }
  return { jobs, skipped }
}

chrome.runtime.onMessage.addListener((message: { type?: string }, _sender: unknown, sendResponse: (value: unknown) => void) => {
  if (message?.type !== 'READ_VISIBLE') return
  try {
    const text = document.body?.innerText ?? ''
    if (RISK_TEXTS.some((item) => text.includes(item))) {
      sendResponse({ risk: true, jobs: [], message: '页面出现安全验证或访问频繁提示，请手动处理后重试。' })
      return
    }
    if (location.pathname.includes('job_detail')) {
      const detail = readDetail()
      sendResponse({ risk: false, jobs: detail ? [detail] : [], skipped: detail ? 0 : 1 })
      return
    }
    const { jobs, skipped } = readCards()
    sendResponse({ risk: false, jobs, skipped })
  } catch {
    sendResponse({ risk: false, jobs: [], skipped: 0, error: '当前页面读取失败，请确认页面已加载完成。' })
  }
  return true
})
