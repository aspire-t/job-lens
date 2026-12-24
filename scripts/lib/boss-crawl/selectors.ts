import type { Page } from '@playwright/test'
import { parseFreshness, parseFreshnessParts, type FreshnessFields } from '../../../src/lib/freshness'
import { extractVisibleDetailData } from '../../../src/lib/visible-detail'
import { classifyPageState, hasLoginWallText } from './risk'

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
  skills: string[]
  benefits: string[]
  recruiterName: string
  recruiterTitle: string
}

type RawJobCard = Omit<JobCard, keyof FreshnessFields>
type DetailBase = Pick<JobDetail, 'title' | 'company' | 'city' | 'salary' | 'experience' | 'degree'>
type DetailVisible = Pick<JobDetail, 'description' | 'skills' | 'benefits' | 'recruiterName' | 'recruiterTitle'>

export const DETAIL_STATUS_SELECTORS = [
  '.job-status',
  '[class*="job-status"]',
  '[class*="publish-status"]',
  '[class*="job-publish"]'
]

export const DETAIL_HR_SELECTORS = [
  '.job-boss-info',
  '.boss-info',
  '.job-detail-boss',
  '[class*="boss-info"]',
  '[class*="recruiter"]',
  '[class*="job-boss"]'
]

export function withFreshness<T extends { rawText: string }>(item: T): T & FreshnessFields {
  return { ...item, ...parseFreshness(item.rawText) }
}

export function hasRiskSignal(text: string) {
  return classifyPageState({ text }).kind === 'risk'
}

export function hasLoginWall(text: string) {
  return hasLoginWallText(text)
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

export async function readScopedFreshness(page: Page): Promise<FreshnessFields> {
  const parts = await page.evaluate((input) => {
    const pick = (selectors: string[]) => {
      for (const selector of selectors) {
        const value = (document.querySelector(selector) as HTMLElement | null)?.textContent?.trim()
        if (value) return value
      }
      return ''
    }
    return {
      statusText: pick(input.statusSelectors),
      hrText: pick(input.hrSelectors)
    }
  }, {
    statusSelectors: DETAIL_STATUS_SELECTORS,
    hrSelectors: DETAIL_HR_SELECTORS
  })
  return parseFreshnessParts(parts)
}

export async function extractJobDetail(page: Page): Promise<JobDetail> {
  const freshness = await readScopedFreshness(page)
  const detail = await page.evaluate((): DetailBase => {
    const pick = (selectors: string[]) => {
      for (const selector of selectors) {
        const value = (document.querySelector(selector) as HTMLElement | null)?.textContent?.trim()
        if (value) return value
      }
      return ''
    }
    return {
      title: pick(['h1', '.job-title', '[class*="job-title"]', '[class*="job-name"]']),
      company: pick(['.company-name', '[class*="company-name"]', '[class*="brand-name"]']),
      city: pick(['.job-address', '[class*="job-address"]', '[class*="location"]', '[class*="city"]']),
      salary: pick(['.salary', '[class*="salary"]', '[class*="job-salary"]']),
      experience: pick(['.job-experience', '[class*="experience"]']),
      degree: pick(['.job-degree', '[class*="degree"]'])
    }
  })
  const visible = await page.evaluate(extractVisibleDetailData as unknown as () => DetailVisible)
  return { ...detail, ...visible, ...freshness }
}

export function isDetailUsable(detail: JobDetail) {
  return Boolean(detail.title && detail.company && detail.description.length >= 20)
}
