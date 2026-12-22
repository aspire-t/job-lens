import { chromium, type BrowserContext, type Page } from '@playwright/test'
import { mkdirSync } from 'fs'
import { resolve } from 'path'
import {
  extractJobCards,
  extractJobDetail,
  hasRiskSignal,
  readVisibleText,
  type JobCard,
  type JobDetail
} from './selectors'

export class RiskStopError extends Error {
  readonly code = 'RISK_DETECTED'
}

export async function assertNoRisk(page: Page) {
  const text = await readVisibleText(page)
  if (hasRiskSignal(text)) {
    throw new RiskStopError('检测到安全验证或访问频繁提示，已停止；请在本机浏览器手动处理')
  }
}

export async function openSession(profile: string): Promise<BrowserContext> {
  const dir = resolve(profile)
  mkdirSync(dir, { recursive: true })
  return chromium.launchPersistentContext(dir, {
    headless: false,
    viewport: { width: 1365, height: 900 }
  })
}

export async function gotoSearchPage(page: Page, keyword: string, city: string, cityCode?: string) {
  const url = new URL('https://www.zhipin.com/web/geek/jobs')
  url.searchParams.set('query', keyword)
  url.searchParams.set('city', cityCode || city)
  await page.goto(url.toString(), { waitUntil: 'domcontentloaded', timeout: 30000 })
  await page.waitForTimeout(2500)
  await assertNoRisk(page)
}

export async function gotoNextPage(page: Page) {
  const next = page.locator('a[class*="next"], button[class*="next"], .page-next').first()
  if (await next.count() === 0) return false
  await next.click()
  await page.waitForTimeout(2000)
  await assertNoRisk(page)
  return true
}

export async function readCards(page: Page): Promise<JobCard[]> {
  await assertNoRisk(page)
  return extractJobCards(page)
}

export async function readDetail(context: BrowserContext, href: string): Promise<JobDetail> {
  const detailPage = await context.newPage()
  try {
    await detailPage.goto(href, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await detailPage.waitForTimeout(1500)
    await assertNoRisk(detailPage)
    return await extractJobDetail(detailPage)
  } finally {
    await detailPage.close()
  }
}

export function throttle(ms: number) {
  return new Promise<void>((done) => setTimeout(done, ms))
}
