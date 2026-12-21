import type { CollectResult, SourceConnector } from './types'

export const commercialScraperConnector: SourceConnector = {
  id: 'commercial-scraper',
  label: '商业数据源',
  isEnabled: (ctx) => ctx.enabled && Boolean(ctx.allowCommercial),
  async collect(): Promise<CollectResult> {
    return { jobs: [], warnings: ['商业抓取 API 默认禁用，接入前需完成授权尽调'] }
  }
}
