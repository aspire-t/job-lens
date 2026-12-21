import { normalizeText } from '../normalize'
import type { CollectResult, SourceConnector } from './types'

function firstLine(lines: string[], pattern: RegExp) {
  const line = lines.find((item) => pattern.test(item))
  return line?.replace(pattern, '').trim() ?? ''
}

export const manualConnector: SourceConnector = {
  id: 'manual',
  label: '手动导入',
  isEnabled: () => true,
  async collect(input: unknown): Promise<CollectResult> {
    const data = input as { text: string; sourceUrl?: string }
    const lines = data.text.split(/\r?\n/).map((item) => normalizeText(item)).filter(Boolean)
    const text = normalizeText(data.text)
    const title = firstLine(lines, /^(职位名称|岗位名称|职位|岗位)[:：]?/)
      || lines[0]?.slice(0, 40)
      || '未命名岗位'
    const company = firstLine(lines, /^(公司名称|公司|企业)[:：]?/) || '未注明公司'
    const city = firstLine(lines, /^(工作地点|城市|地点)[:：]?/) || '未注明'
    const salary = firstLine(lines, /^(薪资|薪资范围|薪酬)[:：]?/)
      || text.match(/\d+(?:\.\d+)?[-~至]\d+(?:\.\d+)?[kK]/)?.[0]
      || '面议'
    const experience = firstLine(lines, /^(经验|工作经验|经验要求)[:：]?/) || '未注明'
    const degree = firstLine(lines, /^(学历|学历要求)[:：]?/) || '未注明'
    const hashKey = Buffer.from(`${title}|${company}|${text.slice(0, 120)}`).toString('base64url').slice(0, 24)
    return {
      jobs: [{
        sourceKey: `manual-${hashKey}`,
        title,
        company,
        city,
        salary,
        experience,
        degree,
        description: text,
        sourceUrl: data.sourceUrl || undefined
      }],
      warnings: []
    }
  }
}
