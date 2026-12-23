import { chromium, type BrowserContext, type Page } from '@playwright/test'
import { mkdirSync } from 'fs'
import { resolve } from 'path'
import { attachRiskLatch, latchedRiskSignal, observeResponse } from './page-risk'
import { classifyPageState } from './risk'
import {
  extractJobCards,
  extractJobDetail,
  hasLoggedInSignal,
  readVisibleText,
  type JobCard,
  type JobDetail
} from './selectors'

export class RiskStopError extends Error {
  readonly code = 'RISK_DETECTED'

  constructor(message: string, readonly reason: string | null = null) {
    super(message)
  }
}

export class LoginRequiredError extends Error {
  readonly code = 'LOGIN_REQUIRED'

  constructor(message: string, readonly reason: string | null = null) {
    super(message)
  }
}

export class PageChangedError extends Error {
  readonly code = 'PAGE_CHANGED'
}

export async function assertNoRisk(page: Page) {
  const latched = await latchedRiskSignal(page)
  if (latched?.kind === 'risk') {
    throw new RiskStopError(
      '检测到安全验证或访问频繁提示，已停止；请在本机浏览器手动处理',
      latched.reason
    )
  }
  const text = await readVisibleText(page)
  const signal = classifyPageState({ url: page.url(), text })
  if (signal.kind === 'risk') {
    throw new RiskStopError(
      '检测到安全验证或访问频繁提示，已停止；请在本机浏览器手动处理',
      signal.reason
    )
  }
  if (signal.kind === 'login') {
    throw new LoginRequiredError(
      '尚未登录 BOSS 直聘，请先运行 npm run crawl:boss -- --login true 登录一次',
      signal.reason
    )
  }
}

export async function openSession(profile: string): Promise<BrowserContext> {
  const dir = resolve(profile)
  mkdirSync(dir, { recursive: true })
  const context = await chromium.launchPersistentContext(dir, {
    headless: false,
    viewport: { width: 1365, height: 900 }
  })
  await context.addInitScript(() => {
    Object.assign(globalThis, { __name: (fn: unknown) => fn })
  })
  context.pages().forEach((page) => attachRiskLatch(page))
  context.on('page', (page) => attachRiskLatch(page))
  return context
}

async function currentRiskSignal(page: Page) {
  const latched = await latchedRiskSignal(page)
  if (latched?.kind === 'risk') return latched
  return classifyPageState({ url: page.url(), text: '' })
}

async function waitForStable(page: Page) {
  await page.waitForLoadState('domcontentloaded').catch(() => undefined)
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const before = await currentRiskSignal(page)
    if (before.kind === 'risk') return
    await page.waitForTimeout(700)
    const after = await currentRiskSignal(page)
    if (after.kind === 'risk') return
    const text = await readVisibleText(page)
    if (text && !text.includes('加载中，请稍候')) return
  }
}

export async function gotoLoginPage(page: Page) {
  const url = new URL('https://www.zhipin.com/web/geek/jobs')
  url.searchParams.set('query', '前端工程师')
  await page.goto(url.toString(), { waitUntil: 'domcontentloaded', timeout: 30000 })
  await waitForStable(page)
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const button = page.getByText('登录/注册').first()
      if (await button.count()) {
        await button.click({ timeout: 5000 })
        await page.waitForTimeout(1500)
      }
      return
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (!/Execution context was destroyed|navigation/i.test(message)) return
      await page.waitForTimeout(800)
    }
  }
}

export async function isLoggedIn(page: Page) {
  const url = page.url()
  if (!url || url === 'about:blank' || url.includes('/passport/login')) return false
  const latched = await latchedRiskSignal(page)
  if (latched?.kind === 'risk') return false
  const text = await readVisibleText(page)
  if (!text) return false
  const signal = classifyPageState({ url, text })
  if (signal.kind === 'risk' || signal.kind === 'login') return false
  const cardCount = await page.locator('a[href*="job_detail"]').count().catch(() => 0)
  return cardCount > 0 || hasLoggedInSignal(text)
}

export async function gotoSearchPage(page: Page, keyword: string, city: string, cityCode?: string) {
  attachRiskLatch(page)
  const url = new URL('https://www.zhipin.com/web/geek/jobs')
  url.searchParams.set('query', keyword)
  url.searchParams.set('city', cityCode || city)
  const response = await page.goto(url.toString(), { waitUntil: 'domcontentloaded', timeout: 30000 })
  await observeResponse(page, response)
  await waitForStable(page)
  await assertNoRisk(page)
}

export async function gotoNextPage(page: Page) {
  attachRiskLatch(page)
  const next = page.locator('a[class*="next"], button[class*="next"], .page-next').first()
  if (await next.count() === 0) return false
  await next.click()
  await waitForStable(page)
  await assertNoRisk(page)
  return true
}

export async function readCards(page: Page): Promise<JobCard[]> {
  await assertNoRisk(page)
  const cards = await extractJobCards(page)
  if (!cards.length) {
    const text = await readVisibleText(page)
    const signal = classifyPageState({ url: page.url(), text, cardCount: 0 })
    if (signal.kind === 'changed') {
      throw new PageChangedError('页面未发现岗位卡片，可能已改版或未加载完成')
    }
  }
  return cards
}

export async function readDetail(context: BrowserContext, href: string): Promise<JobDetail> {
  const detailPage = await context.newPage()
  attachRiskLatch(detailPage)
  try {
    const response = await detailPage.goto(href, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await observeResponse(detailPage, response)
    await waitForStable(detailPage)
    await assertNoRisk(detailPage)
    return await extractJobDetail(detailPage)
  } finally {
    await detailPage.close()
  }
}

export function throttle(ms: number) {
  return new Promise<void>((done) => setTimeout(done, ms))
}
