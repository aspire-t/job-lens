import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { describe, expect, it, vi } from 'vitest'
import { buildChromeLaunchArgs, resolveChromeBinary } from '../../scripts/lib/boss-crawl/chrome'
import { humanPageDelayMs, planHumanScroll } from '../../scripts/lib/boss-crawl/pacing'
import { clearPendingCrawl, loadPendingCrawl, pendingCrawlPath, savePendingCrawl } from '../../scripts/lib/boss-crawl/pending'
import { classifyPageState } from '../../scripts/lib/boss-crawl/risk'
import { latchedRiskSignal, observeResponse } from '../../scripts/lib/boss-crawl/page-risk'
import { viewHasMore } from '../../scripts/lib/boss-crawl/bridge'

describe('BOSS 采集加固', () => {
  it('识别更多风控响应与登录状态', () => {
    expect(classifyPageState({ text: '', status: 401 }).kind).toBe('login')
    expect(classifyPageState({ text: '', code: 31 }).kind).toBe('risk')
    expect(classifyPageState({ text: '', code: 37 }).kind).toBe('risk')
    expect(classifyPageState({ text: '请完成安全校验后再试' }).kind).toBe('risk')
    expect(classifyPageState({ text: '操作太频繁，请稍后再试' }).kind).toBe('risk')
  })

  it('生成随机滚动步骤和页间等待', () => {
    const zero = planHumanScroll(() => 0)
    expect(zero.length).toBeGreaterThanOrEqual(3)
    expect(zero.every((step) => step.delta > 0 && step.pauseMs > 0)).toBe(true)
    const high = humanPageDelayMs(3000, () => 1)
    const low = humanPageDelayMs(3000, () => 0)
    expect(low).toBeGreaterThanOrEqual(8000)
    expect(high).toBeGreaterThan(low)
  })

  it('被动响应识别 code=31 与 message 中的风控关键词', async () => {
    const page = { url: () => 'https://www.zhipin.com/web/geek/jobs', evaluate: vi.fn(async () => ''), on: vi.fn() }
    await observeResponse(page as never, {
      url: () => 'https://www.zhipin.com/wapi/zpgeek/search/joblist.json',
      status: () => 200,
      headers: () => ({ 'content-type': 'application/json' }),
      json: async () => ({ code: 31, message: '' })
    } as never)
    expect(await latchedRiskSignal(page as never)).toMatchObject({ kind: 'risk', reason: 'risk_code' })
    const page2 = { url: () => 'https://www.zhipin.com/web/geek/jobs', evaluate: vi.fn(async () => ''), on: vi.fn() }
    await observeResponse(page2 as never, {
      url: () => 'https://www.zhipin.com/wapi/zpgeek/search/joblist.json',
      status: () => 200,
      headers: () => ({ 'content-type': 'application/json' }),
      json: async () => ({ code: 0, message: '访问频繁，请稍后再试' })
    } as never)
    expect(await latchedRiskSignal(page2 as never)).toMatchObject({ kind: 'risk', reason: 'risk_text' })
  })

  it('识别列表没有更多标记', () => {
    expect(viewHasMore({ hasMore: false })).toBe(false)
    expect(viewHasMore({ noMore: true })).toBe(false)
    expect(viewHasMore({ hasMore: true, noMore: false })).toBe(true)
    expect(viewHasMore({})).toBe(true)
  })

  it('保存并恢复待导入的采集结果', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-pending-'))
    try {
      const stateFile = join(dir, 'boss-crawl-abc.json')
      expect(pendingCrawlPath(stateFile)).toBe(join(dir, 'boss-crawl-abc.pending.json'))
      const payload = {
        items: [{
          sourceUrl: 'https://www.zhipin.com/job_detail/a.html',
          title: '前端',
          company: '示例公司',
          city: '上海',
          salary: '面议',
          experience: '3-5年',
          degree: '本科',
          description: '负责前端开发',
          confirmed: true as const
        }],
        keys: ['https://www.zhipin.com/job_detail/a.html'],
        savedAt: '2026-12-25T00:00:00.000Z'
      }
      savePendingCrawl(stateFile, payload)
      expect(loadPendingCrawl(stateFile)).toEqual(payload)
      clearPendingCrawl(stateFile)
      expect(loadPendingCrawl(stateFile)).toBeNull()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('构造专用 Chrome 启动参数并支持指定浏览器', () => {
    const args = buildChromeLaunchArgs({ port: 9222, profileDir: '/tmp/p', url: 'https://www.zhipin.com' })
    expect(args).toContain('--remote-debugging-port=9222')
    expect(args).toContain('--remote-debugging-address=127.0.0.1')
    expect(args).toContain('--user-data-dir=/tmp/p')
    expect(args.at(-1)).toBe('https://www.zhipin.com')
    expect(resolveChromeBinary({ CHROME_PATH: '/custom/chrome' })).toBe('/custom/chrome')
  })
})
