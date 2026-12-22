const RISK_TEXTS = ['安全验证', '验证码', '滑动验证', '访问频繁', '操作过于频繁', '请稍后再试']

type VisibleJob = {
  sourceUrl: string
  title: string
  company: string
  city: string
  salary: string
  description: string
  confirmed: true
}

function pick(root: ParentNode, selectors: string[]) {
  for (const selector of selectors) {
    const value = (root.querySelector(selector) as HTMLElement | null)?.textContent?.trim()
    if (value) return value
  }
  return ''
}

function readDetail(): VisibleJob | null {
  const description = pick(document, [
    '.job-detail',
    '.job-description',
    '[class*="job-detail"]',
    '[class*="job-description"]',
    'article'
  ]) || (document.body?.innerText ?? '').slice(0, 8000)
  const job = {
    sourceUrl: location.href,
    title: pick(document, ['h1', '.job-title', '[class*="job-title"]']),
    company: pick(document, ['.company-name', '[class*="company-name"]']),
    city: pick(document, ['.job-address', '[class*="job-address"]', '[class*="location"]']),
    salary: pick(document, ['.salary', '[class*="salary"]']),
    description,
    confirmed: true as const
  }
  return job.title && job.company && job.description.length >= 20 ? job : null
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
    const description = (card as HTMLElement).innerText?.trim() ?? ''
    if (description.length < 20) {
      skipped += 1
      continue
    }
    jobs.push({
      sourceUrl: anchor.href,
      title: pick(card, ['.job-title', '[class*="job-title"]']),
      company: pick(card, ['.company-name', '[class*="company-name"]']),
      city: pick(card, ['.job-address', '[class*="job-address"]', '[class*="location"]']),
      salary: pick(card, ['.salary', '[class*="salary"]']),
      description,
      confirmed: true
    })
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
