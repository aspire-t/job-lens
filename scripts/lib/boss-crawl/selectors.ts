import type { Page } from '@playwright/test'

const RISK_TEXTS = [
  '安全验证',
  '验证码',
  '滑动验证',
  '访问频繁',
  '操作过于频繁',
  '请稍后再试',
  '异常登录',
  '风险验证'
]

export type JobCard = {
  href: string
  title: string
  company: string
  city: string
  salary: string
  rawText: string
}

export type JobDetail = {
  title: string
  company: string
  city: string
  salary: string
  experience: string
  degree: string
  description: string
}

export function hasRiskSignal(text: string) {
  return RISK_TEXTS.some((item) => text.includes(item))
}

export async function readVisibleText(page: Page) {
  return page.evaluate(() => document.body?.innerText ?? '')
}

export async function extractJobCards(page: Page): Promise<JobCard[]> {
  return page.evaluate(() => {
    const pick = (root: Element, selectors: string[]) => {
      for (const selector of selectors) {
        const value = (root.querySelector(selector) as HTMLElement | null)?.textContent?.trim()
        if (value) return value
      }
      return ''
    }
    const cards = Array.from(document.querySelectorAll(
      'li[class*="job-card"], div[class*="job-card"], .job-card-wrapper, .job-card-box'
    ))
    const seen = new Set<string>()
    const result: JobCard[] = []
    for (const card of cards) {
      const anchor = card.querySelector('a[href*="job_detail"]') as HTMLAnchorElement | null
      if (!anchor?.href || seen.has(anchor.href)) continue
      seen.add(anchor.href)
      result.push({
        href: anchor.href,
        title: pick(card, ['.job-title', '[class*="job-title"]', '[class*="job-name"]']),
        company: pick(card, ['.company-name', '[class*="company-name"]', '[class*="brand-name"]']),
        city: pick(card, ['.job-address', '[class*="job-address"]', '[class*="location"]', '[class*="city"]']),
        salary: pick(card, ['.salary', '[class*="salary"]', '[class*="job-salary"]']),
        rawText: (card as HTMLElement).innerText?.trim().slice(0, 2000) ?? ''
      })
    }
    if (!result.length) {
      document.querySelectorAll('a[href*="job_detail"]').forEach((anchor) => {
        const href = (anchor as HTMLAnchorElement).href
        if (!href || seen.has(href)) return
        seen.add(href)
        const root = anchor.closest('li, div') ?? anchor
        result.push({
          href,
          title: pick(root, ['.job-title', '[class*="job-title"]', '[class*="job-name"]']),
          company: pick(root, ['.company-name', '[class*="company-name"]', '[class*="brand-name"]']),
          city: pick(root, ['.job-address', '[class*="job-address"]', '[class*="location"]', '[class*="city"]']),
          salary: pick(root, ['.salary', '[class*="salary"]', '[class*="job-salary"]']),
          rawText: (root as HTMLElement).innerText?.trim().slice(0, 2000) ?? ''
        })
      })
    }
    return result
  })
}

export async function extractJobDetail(page: Page): Promise<JobDetail> {
  return page.evaluate(() => {
    const pick = (selectors: string[]) => {
      for (const selector of selectors) {
        const value = (document.querySelector(selector) as HTMLElement | null)?.textContent?.trim()
        if (value) return value
      }
      return ''
    }
    const description = pick([
      '.job-detail',
      '.job-description',
      '[class*="job-detail"]',
      '[class*="job-description"]',
      'article'
    ]) || (document.body?.innerText ?? '').slice(0, 8000)
    return {
      title: pick(['h1', '.job-title', '[class*="job-title"]', '[class*="job-name"]']),
      company: pick(['.company-name', '[class*="company-name"]', '[class*="brand-name"]']),
      city: pick(['.job-address', '[class*="job-address"]', '[class*="location"]', '[class*="city"]']),
      salary: pick(['.salary', '[class*="salary"]', '[class*="job-salary"]']),
      experience: pick(['.job-experience', '[class*="experience"]']),
      degree: pick(['.job-degree', '[class*="degree"]']),
      description
    }
  })
}

export function isDetailUsable(detail: JobDetail) {
  return Boolean(detail.title && detail.company && detail.description.length >= 20)
}
