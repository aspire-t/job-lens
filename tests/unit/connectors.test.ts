import { describe, expect, it } from 'vitest'
import { connectors, getConnector } from '@/lib/connectors/registry'
import { manualConnector } from '@/lib/connectors/manual'
import { bossConnector } from '@/lib/connectors/boss'

describe('connectors', () => {
  it('registers all connectors', () => {
    expect(connectors.map((connector) => connector.id)).toEqual([
      'manual', 'browser-assisted', 'boss-zhipin', 'public-api', 'commercial-scraper'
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

  it('requires explicit consent for BOSS import', async () => {
    const input = {
      sourceUrl: 'https://www.zhipin.com/job_detail/test.html',
      title: '前端工程师',
      company: '星环科技',
      city: '上海',
      salary: '25-40K',
      description: '负责前端架构与组件建设，熟悉 React 与 TypeScript。'
    }
    const denied = await bossConnector.collect(input, { userId: 'test', enabled: true })
    expect(denied.jobs).toHaveLength(0)

    const allowed = await bossConnector.collect(input, { userId: 'test', enabled: true, bossConsent: true })
    expect(allowed.jobs[0].sourceKey).toContain('boss-')
    expect(allowed.jobs[0].title).toBe('前端工程师')
  })

  it('passes visible freshness metadata through BOSS collection', async () => {
    const result = await bossConnector.collect({
      sourceUrl: 'https://www.zhipin.com/job_detail/fresh.html',
      title: '前端工程师',
      company: '星环科技',
      city: '上海',
      salary: '25-40K',
      description: '负责前端架构与组件建设，熟悉 React 与 TypeScript。',
      publishStatus: 'new',
      hrActiveLabel: '刚刚活跃',
      postedAt: null
    }, { userId: 'test', enabled: true, bossConsent: true })

    expect(result.jobs[0]).toMatchObject({
      publishStatus: 'new',
      hrActiveLabel: '刚刚活跃',
      postedAt: null
    })
  })

  it('collects a batch of BOSS jobs with stable source keys', async () => {
    const items = [
      {
        sourceUrl: 'https://www.zhipin.com/job_detail/a.html',
        title: '前端工程师',
        company: '星环科技',
        city: '上海',
        salary: '25-40K',
        description: '负责前端架构与组件建设，熟悉 React 与 TypeScript。'
      },
      {
        sourceUrl: 'https://www.zhipin.com/job_detail/b.html',
        title: '后端工程师',
        company: '星环科技',
        city: '上海',
        salary: '30-50K',
        description: '负责服务端架构与组件建设，熟悉 Node.js 与 PostgreSQL。'
      }
    ]
    const result = await bossConnector.collect(items, { userId: 'test', enabled: true, bossConsent: true })
    expect(result.jobs).toHaveLength(2)
    expect(result.jobs[0].sourceKey).not.toBe(result.jobs[1].sourceKey)
    expect(result.jobs[1].title).toBe('后端工程师')
  })
})
