import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const handlers: Record<string, Array<(...args: unknown[]) => void>> = {}
  const page = {
    on(event: string, handler: (...args: unknown[]) => void) {
      handlers[event] = [...(handlers[event] ?? []), handler]
      return page
    },
    emit(event: string, ...args: unknown[]) {
      for (const handler of handlers[event] ?? []) handler(...args)
    },
    goto: async () => {},
    evaluate: async (_codeOrFn: unknown, _arg?: unknown): Promise<unknown> => '',
    url: () => 'https://www.zhipin.com/web/geek/jobs',
    close: async () => {}
  }
  const browser = {
    contexts: () => [{ newPage: async () => page }],
    browserType: () => ({ name: () => 'chromium' }),
    close: async () => {}
  }
  return { page, browser, connect: async () => browser }
})

vi.mock('@playwright/test', () => ({
  chromium: { connectOverCDP: mocks.connect }
}))

import { createCdpSession } from '../../scripts/lib/boss-crawl/cdp'

function fakeResponse(input: { url: string; status?: number; body: unknown }) {
  return {
    url: () => input.url,
    status: () => input.status ?? 200,
    headers: () => ({ 'content-type': 'application/json' }),
    json: async () => input.body
  }
}

describe('CDP 被动 joblist 捕获会话', () => {
  it('旁听页面自身 joblist 响应并读取风控信号', async () => {
    const { session } = await createCdpSession('http://127.0.0.1:9222')
    await session.open('https://www.zhipin.com/web/geek/jobs?query=前端')
    mocks.page.emit('response', fakeResponse({
      url: 'https://www.zhipin.com/wapi/zpgeek/search/joblist.json?query=前端',
      body: {
        code: 0,
        message: 'Success',
        zpData: {
          hasMore: false,
          jobList: [{
            encryptJobId: 'abc123',
            jobName: '前端工程师',
            salaryDesc: '20-40K·16薪',
            brandName: '示例公司'
          }]
        }
      }
    }))
    const captured = await session.readCapturedJobList()
    expect(captured.responseCount).toBe(1)
    expect(captured.hasMore).toBe(false)
    expect(captured.jobs[0]).toMatchObject({
      sourceUrl: 'https://www.zhipin.com/job_detail/abc123.html',
      salary: '20-40K·16薪'
    })

    mocks.page.emit('response', fakeResponse({
      url: 'https://www.zhipin.com/wapi/zpgeek/search/joblist.json?query=前端',
      body: { code: 31, message: '' }
    }))
    expect(await session.riskSignal()).toMatchObject({ kind: 'risk' })
    await session.close()
  })

  it('在已登录页面上下文请求 JSON 并解密 PUA 薪资', async () => {
    const { session } = await createCdpSession('http://127.0.0.1:9222')
    await session.open('https://www.zhipin.com/web/geek/jobs?query=前端')
    mocks.page.evaluate = async (_fn: unknown, arg?: unknown): Promise<unknown> => {
      if (typeof arg === 'string') {
        return { url: arg, status: 200, body: { code: 0, zpData: { jobList: [] } } }
      }
      if (arg && typeof arg === 'object' && 'text' in arg) return '20-30K'
      return ''
    }
    const response = await session.fetchJson('https://www.zhipin.com/wapi/zpgeek/search/joblist.json?page=1')
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ code: 0 })
    await expect(session.decodeSalary('\uE031\uE032K')).resolves.toBe('20-30K')
    await expect(session.decodeSalary('20K')).resolves.toBe('20K')
    await session.close()
  })
})
