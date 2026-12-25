import { chromium } from '@playwright/test'
import {
  extractJobListResponse,
  isJobListResponseUrl,
  type CapturedJob
} from './joblist'
import { attachRiskLatch, latchedRiskSignal } from './page-risk'
import { buildScrollByJs, planHumanScroll } from './pacing'
import { decodePuaInPage, hasPuaGlyphs } from './font'
import { extractJobDetail, readVisibleText, type JobDetail } from './selectors'
import { classifyPageState, type PageSignal } from './risk'

export type CapturedJobList = {
  jobs: CapturedJob[]
  hasMore: boolean | null
  responseCount: number
}

export type ActiveJsonResponse = {
  url: string
  status: number
  body: unknown
  error?: string
}

export type CapturedDetailPage = {
  url: string
  detail: JobDetail | null
  signal: PageSignal
}

export type CdpPageSession = {
  open(url: string): Promise<void>
  evaluate(code: string): Promise<Record<string, unknown>>
  fetchJson(url: string): Promise<ActiveJsonResponse>
  readCapturedJobList(): Promise<CapturedJobList>
  extractDetailPage(url: string): Promise<CapturedDetailPage>
  decodeSalary(text: string): Promise<string | null>
  riskSignal(): Promise<PageSignal | null>
  close(): Promise<void>
}

export class CdpError extends Error {
  constructor(readonly code: string, message: string) {
    super(message)
  }
}

export function normalizeCdpEndpoint(raw?: string | null): string {
  const value = (raw ?? '').trim() || 'http://127.0.0.1:9222'
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    throw new CdpError('INVALID_CDP_URL', `CDP 地址格式不正确：${value}`)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'ws:') {
    throw new CdpError('INVALID_CDP_URL', `CDP 地址仅支持 http:// 或 ws://：${value}`)
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, '')
  const local = host === '127.0.0.1' || host === 'localhost' || host === '::1'
  if (!local) {
    throw new CdpError('CDP_URL_NOT_LOCAL', 'CDP 只允许连接本机 Chrome（127.0.0.1 / localhost / ::1）')
  }
  return parsed.toString().replace(/\/$/, '')
}

export async function createCdpSession(endpoint: string): Promise<{ session: CdpPageSession; browserName: string }> {
  const url = normalizeCdpEndpoint(endpoint)
  let browser: Awaited<ReturnType<typeof chromium.connectOverCDP>>
  try {
    browser = await chromium.connectOverCDP(url, { timeout: 10000 })
  } catch (error) {
    const detail = error instanceof Error ? error.message.split('\n')[0] : ''
    throw new CdpError(
      'CDP_CONNECT_FAILED',
      `无法连接本机 Chrome 调试端口 ${url}${detail ? `：${detail}` : ''}。请先用调试端口启动 Chrome 并登录 BOSS。`
    )
  }
  const context = browser.contexts()[0]
  if (!context) {
    await browser.close().catch(() => {})
    throw new CdpError('CDP_NO_CONTEXT', '已连接 Chrome，但没有可用的浏览器上下文')
  }
  const page = await context.newPage()
  let pageClosed = false
  attachRiskLatch(page)

  const capturedJobs = new Map<string, CapturedJob>()
  let capturedHasMore: boolean | null = null
  let captureResponseCount = 0
  let captureGeneration = 0
  let pendingCaptures: Array<Promise<void>> = []

  page.on('response', (response) => {
    if (!isJobListResponseUrl(response.url())) return
    if (response.status() < 200 || response.status() >= 300) return
    const generation = captureGeneration
    const task = (async () => {
      try {
        const payload = await response.json()
        if (generation !== captureGeneration) return
        const extracted = extractJobListResponse(payload)
        if (extracted.jobs.length === 0 && extracted.hasMore === null && extracted.code === null) return
        captureResponseCount += 1
        for (const job of extracted.jobs) {
          capturedJobs.set(job.sourceUrl, job)
        }
        if (extracted.hasMore !== null) capturedHasMore = extracted.hasMore
      } catch {
        // 响应体不可读时忽略本次旁听，继续使用 DOM 结果
      }
    })()
    pendingCaptures.push(task)
  })

  return {
    browserName: browser.browserType().name(),
    session: {
      async open(target: string) {
        captureGeneration += 1
        capturedJobs.clear()
        capturedHasMore = null
        captureResponseCount = 0
        pendingCaptures = []
        try {
          await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 45000 })
        } catch (error) {
          if (error instanceof Error && /Target page, context or browser has been closed/i.test(error.message)) {
            throw new CdpError('CDP_DISCONNECTED', 'Chrome 连接已断开，请确认浏览器仍在运行')
          }
          throw new CdpError('PAGE_OPEN_FAILED', '打开 BOSS 搜索页失败，请检查网络后重试')
        }
      },
      async evaluate(code: string) {
        for (let attempt = 0; attempt < 3; attempt += 1) {
          try {
            const raw = await page.evaluate(code)
            if (typeof raw === 'string') return JSON.parse(raw) as Record<string, unknown>
            if (raw && typeof raw === 'object') return raw as Record<string, unknown>
            return {}
          } catch (error) {
            if (error instanceof CdpError) throw error
            const message = error instanceof Error ? error.message : ''
            if (/Target page, context or browser has been closed/i.test(message)) {
              throw new CdpError('CDP_DISCONNECTED', 'Chrome 连接已断开，请确认浏览器仍在运行')
            }
            if (/Execution context was destroyed|Cannot find context|navigation/i.test(message) && attempt < 2) {
              await new Promise((done) => setTimeout(done, 800))
              continue
            }
            throw new CdpError('PAGE_EVALUATE_FAILED', '读取 BOSS 页面失败，请确认页面可正常访问')
          }
        }
        throw new CdpError('PAGE_EVALUATE_FAILED', '读取 BOSS 页面失败，请确认页面可正常访问')
      },
      async fetchJson(target: string) {
        try {
          const raw = await page.evaluate(async (targetUrl: string) => {
            try {
              const response = await fetch(targetUrl, {
                credentials: 'include',
                headers: { accept: 'application/json, text/plain, */*' }
              })
              const text = await response.text()
              let body: unknown = null
              if (text) {
                try {
                  body = JSON.parse(text)
                } catch {
                  body = text
                }
              }
              return { url: response.url || targetUrl, status: response.status, body }
            } catch (error) {
              return {
                url: targetUrl,
                status: 0,
                body: null,
                error: error instanceof Error ? error.message : String(error)
              }
            }
          }, target)
          if (raw && typeof raw === 'object') return raw as ActiveJsonResponse
          if (typeof raw === 'string' && raw) {
            try {
              return JSON.parse(raw) as ActiveJsonResponse
            } catch {
              return { url: target, status: 0, body: null, error: '响应解析失败' }
            }
          }
          return { url: target, status: 0, body: null, error: '响应为空' }
        } catch (error) {
          const message = error instanceof Error ? error.message : ''
          if (/Target page, context or browser has been closed/i.test(message)) {
            throw new CdpError('CDP_DISCONNECTED', 'Chrome 连接已断开，请确认浏览器仍在运行')
          }
          return { url: target, status: 0, body: null, error: message || '请求失败' }
        }
      },
      async extractDetailPage(target: string) {
        const detailPage = await context.newPage()
        let detailPageClosed = false
        try {
          attachRiskLatch(detailPage)
          await detailPage.goto(target, { waitUntil: 'domcontentloaded', timeout: 45000 })
          await new Promise((done) => setTimeout(done, 1000 + Math.round(Math.random() * 1500)))
          for (const step of planHumanScroll()) {
            try {
              await detailPage.evaluate(buildScrollByJs(step.delta))
            } catch {
              // 滚动失败不阻断当前详情页读取
            }
            await new Promise((done) => setTimeout(done, step.pauseMs))
          }
          const latched = await latchedRiskSignal(detailPage)
          const url = detailPage.url() || target
          if (latched?.kind === 'risk') return { url, detail: null, signal: latched }
          const visibleText = await readVisibleText(detailPage).catch(() => '')
          const pageSignal = classifyPageState({ url, text: visibleText })
          if (pageSignal.kind === 'risk' || pageSignal.kind === 'login') {
            return { url, detail: null, signal: pageSignal }
          }
          const detail = await extractJobDetail(detailPage)
          if (detail.salary && hasPuaGlyphs(detail.salary)) {
            let decoded: string | null = null
            try {
              const raw = await detailPage.evaluate(decodePuaInPage, { text: detail.salary })
              decoded = typeof raw === 'string' && raw ? raw : null
            } catch {
              decoded = null
            }
            detail.salary = decoded ?? '面议'
          }
          return { url, detail, signal: pageSignal }
        } catch (error) {
          const message = error instanceof Error ? error.message : ''
          if (/Target page, context or browser has been closed/i.test(message)) {
            throw new CdpError('CDP_DISCONNECTED', 'Chrome 连接已断开，请确认浏览器仍在运行')
          }
          return { url: target, detail: null, signal: { kind: 'changed', reason: message || '详情页读取失败' } }
        } finally {
          if (!detailPageClosed) {
            detailPageClosed = true
            await detailPage.close().catch(() => {})
          }
        }
      },
      async decodeSalary(text: string) {
        if (!hasPuaGlyphs(text)) return text
        try {
          const raw = await page.evaluate(decodePuaInPage, { text })
          return typeof raw === 'string' && raw && !hasPuaGlyphs(raw) ? raw : null
        } catch {
          return null
        }
      },
      async readCapturedJobList() {
        if (pendingCaptures.length) {
          const pending = pendingCaptures.splice(0)
          await Promise.allSettled(pending)
        }
        return {
          jobs: Array.from(capturedJobs.values()),
          hasMore: capturedHasMore,
          responseCount: captureResponseCount
        }
      },
      async riskSignal() {
        return latchedRiskSignal(page)
      },
      async close() {
        if (!pageClosed) {
          pageClosed = true
          await page.close().catch(() => {})
        }
        await browser.close().catch(() => {})
      }
    }
  }
}

export type CdpCheckItem = {
  name: 'cdp' | 'boss_login'
  ok: boolean
  detail: string
}

export function buildCdpCheckReport(input: {
  connectError?: string | null
  loginSignal?: { kind: string; reason: string | null } | null
  cardCount?: number
}): { ok: boolean; items: CdpCheckItem[]; cardCount?: number } {
  const items: CdpCheckItem[] = [
    {
      name: 'cdp',
      ok: !input.connectError,
      detail: input.connectError ? `CDP 连接失败：${input.connectError}` : '已连接本机 Chrome 调试端口'
    }
  ]
  if (input.loginSignal) {
    const kind = input.loginSignal.kind
    const loginOk = kind === 'ok' || kind === 'changed' || kind === 'empty'
    const detail =
      kind === 'empty'
        ? 'BOSS 已登录，但当前关键词/城市无匹配结果'
        : loginOk
          ? `BOSS 已登录，当前可见岗位卡片 ${input.cardCount ?? 0} 条`
          : kind === 'login'
            ? 'BOSS 未登录，请先在这个 Chrome 里登录 BOSS'
            : kind === 'risk'
              ? '检测到安全验证/风控，请手动处理后重试（不要绕过平台风控）'
              : '未能识别 BOSS 页面状态'
    items.push({ name: 'boss_login', ok: loginOk, detail })
  }
  return {
    ok: items.every((item) => item.ok),
    items,
    ...(input.cardCount !== undefined ? { cardCount: input.cardCount } : {})
  }
}
