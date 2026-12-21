import { describe, expect, it } from 'vitest'
import { connectors, getConnector } from '@/lib/connectors/registry'
import { manualConnector } from '@/lib/connectors/manual'

describe('connectors', () => {
  it('registers all connectors', () => {
    expect(connectors.map((connector) => connector.id)).toEqual([
      'manual', 'browser-assisted', 'public-api', 'commercial-scraper'
    ])
  })

  it('finds connector by id', () => {
    expect(getConnector('manual')?.label).toBe('手动导入')
  })

  it('disables commercial scraper by default', () => {
    const connector = getConnector('commercial-scraper')
    expect(connector?.isEnabled({ userId: 'test', enabled: false, allowCommercial: false })).toBe(false)
  })

  it('parses manual JD text', async () => {
    const text = ['职位名称：高级前端工程师', '公司名称：星环科技', '工作地点：上海', '薪资：25-40K', '使用 React 与 TypeScript'].join('\n')
    const result = await manualConnector.collect({ text }, { userId: 'test', enabled: true })
    expect(result.jobs[0].title).toBe('高级前端工程师')
    expect(result.jobs[0].company).toBe('星环科技')
  })
})
