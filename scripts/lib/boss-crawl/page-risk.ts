import type { Page, Response } from '@playwright/test'
import { classifyPageState, type PageSignal } from './risk'

type RiskLatch = {
  signal: PageSignal | null
  pending: Array<Promise<void>>
  attached: boolean
}

const latches = new WeakMap<object, RiskLatch>()

function getLatch(page: Page): RiskLatch {
  const key = page as unknown as object
  let latch = latches.get(key)
  if (!latch) {
    latch = { signal: null, pending: [], attached: false }
    latches.set(key, latch)
  }
  return latch
}

function latchSignal(latch: RiskLatch, signal: PageSignal | null) {
  if (!signal || signal.kind !== 'risk') return
  if (!latch.signal) latch.signal = signal
}

function observeUrl(latch: RiskLatch, url: string) {
  if (!url) return
  latchSignal(latch, classifyPageState({ url, text: '' }))
}

async function inspectResponse(response: Response | null | undefined): Promise<PageSignal | null> {
  if (!response) return null
  const url = typeof response.url === 'function' ? response.url() : ''
  const status = typeof response.status === 'function' ? response.status() : undefined
  const fromUrlOrStatus = classifyPageState({ url, text: '', status })
  if (fromUrlOrStatus.kind === 'risk') return fromUrlOrStatus
  if (!url.includes('zhipin.com')) return null

  let headers: Record<string, string> = {}
  try {
    headers = typeof response.headers === 'function' ? response.headers() : {}
  } catch {
    headers = {}
  }
  const location = headers.location ?? ''
  if (location) {
    const fromLocation = classifyPageState({ url: location, text: '' })
    if (fromLocation.kind === 'risk') return fromLocation
  }
  const contentType = headers['content-type'] ?? ''
  if (!contentType.includes('json')) return null
  try {
    const body = await response.json() as { code?: number | string; message?: unknown } | null
    const message = typeof body?.message === 'string' ? body.message : ''
    const fromBody = classifyPageState({
      url,
      text: message,
      status,
      code: body?.code
    })
    if (fromBody.kind === 'risk') return fromBody
  } catch {
    // 响应体不可读时不阻断页面正常流程
  }
  return null
}

export function attachRiskLatch(page: Page): void {
  const latch = getLatch(page)
  if (latch.attached) return
  latch.attached = true
  if (typeof page.on !== 'function') return
  page.on('response', (response) => {
    const pending = inspectResponse(response)
      .then((signal) => latchSignal(latch, signal))
      .catch(() => undefined)
    latch.pending.push(pending)
  })
  page.on('framenavigated', (frame) => {
    try {
      if (typeof frame.parentFrame === 'function' && frame.parentFrame() !== null) return
      observeUrl(latch, frame.url())
    } catch {
      // 忽略无法读取的 frame 事件
    }
  })
  observeUrl(latch, page.url())
}

export async function observeResponse(page: Page, response: Response | null | undefined): Promise<void> {
  attachRiskLatch(page)
  const latch = getLatch(page)
  if (!response) return
  const signal = await inspectResponse(response)
  latchSignal(latch, signal)
}

export async function latchedRiskSignal(page: Page): Promise<PageSignal | null> {
  const latch = getLatch(page)
  if (latch.pending.length) {
    const pending = latch.pending.splice(0)
    await Promise.allSettled(pending)
  }
  return latch.signal
}
