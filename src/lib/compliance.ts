import { config } from './config'

export const sourceLabels: Record<string, string> = {
  demo: '演示岗位',
  manual: '手动导入',
  'browser-assisted': '本机辅助导入',
  'boss-zhipin': 'BOSS 直聘本机导入',
  'public-api': '公开数据源',
  'commercial-scraper': '商业数据源'
}

export function getRetentionDate() {
  return new Date(Date.now() + config.retentionDays * 24 * 60 * 60 * 1000)
}

export function sourceLabel(source: string) {
  return sourceLabels[source] ?? source
}

export function importHint() {
  return '职览只整理你主动提供的岗位信息。请遵守招聘平台服务协议，不要使用本工具进行批量抓取、自动打招呼或规避平台风控。'
}
