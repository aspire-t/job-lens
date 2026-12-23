import type { Page } from '@playwright/test'
import { parseFreshness, type FreshnessFields } from '../../../src/lib/freshness'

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

export type JobCard = FreshnessFields & {
  href: string
  title: string
  company: string
  city: string
  salary: string
  rawText: string
}

export type JobDetail = FreshnessFields & {
  title: string
  company: string
  city: string
  salary: string
  experience: string
  degree: string
  description: string
}

type RawJobCard = Omit<JobCard, keyof FreshnessFields>
type RawJobDetail = Omit<JobDetail, keyof FreshnessFields> & { rawText: string }

export function withFreshness<T extends { rawText: string }>(item: T): T & FreshnessFields {
  return { ...item, ...parseFreshness(item.rawText) }
}

export function hasRiskSignal(text: string) {
  return RISK_TEXTS.some((item) => text.includes(item))
}

const LOGIN_FORM_TEXTS = ['登录/注册', '请先登录', '登录后查看', '扫码登录', '短信登录', '验证码登录', '密码登录', '立即登录', 'BOSS直聘APP扫码']

export function hasLoginWall(text: string) {
  return LOGIN_FORM_TEXTS.some((item) => text.includes(item))
}

export function hasLoggedInSignal(text: string) {
  return /推荐职位|我的简历|求职期望|沟通|消息中心|在线简历/.test(text)
}

export async function readVisibleText(page: Page) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      return await page.evaluate(() => document.body?.innerText ?? '')
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (!/Execution context was destroyed|navigation|Target closed/i.test(message)) throw error
      await page.waitForTimeout(600)
    }
  }
  return ''
}

export async function extractJobCards(page: Page): Promise<JobCard[]> {
  const cards = await page.evaluate((): RawJobCard[] => {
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
    const result: RawJobCard[] = []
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
  return cards.map(withFreshness)
}

export async function extractJobDetail(page: Page): Promise<JobDetail> {
  const detail = await page.evaluate((): RawJobDetail => {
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
      description,
      rawText: (document.body?.innerText ?? '').slice(0, 2000)
    }
  })
  return withFreshness(detail)
}

export function isDetailUsable(detail: JobDetail) {
  return Boolean(detail.title && detail.company && detail.description.length >= 20)
}
