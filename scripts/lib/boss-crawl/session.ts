import type { Page } from '@playwright/test'
import { latchedRiskSignal } from './page-risk'
import { classifyPageState } from './risk'
import {
  extractJobCards,
  hasLoggedInSignal,
  readVisibleText,
  type JobCard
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
      '尚未登录 BOSS 直聘，请先在真实 Chrome 中手动登录',
      signal.reason
    )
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

export function throttle(ms: number) {
  return new Promise<void>((done) => setTimeout(done, ms))
}
