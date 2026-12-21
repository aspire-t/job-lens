import type { CollectResult, SourceConnector } from './types'

export const publicApiConnector: SourceConnector = {
  id: 'public-api',
  label: '公开数据源',
  isEnabled: () => false,
  async collect(): Promise<CollectResult> {
    return { jobs: [], warnings: ['公开数据源连接器尚未配置'] }
  }
}
