import { createHash } from 'crypto'
import type { CollectResult, SourceConnector } from './types'

export const bossConnector: SourceConnector = {
  id: 'boss-zhipin',
  label: 'BOSS 直聘本机导入',
  isEnabled: (ctx) => ctx.enabled && Boolean(ctx.bossConsent),
  async collect(input: unknown, ctx: Parameters<SourceConnector['collect']>[1]): Promise<CollectResult> {
    if (!this.isEnabled(ctx)) {
      return { jobs: [], warnings: ['未获得用户确认，BOSS 直聘导入未执行'] }
    }
    const items = Array.isArray(input) ? input : [input]
    const jobs = items.map((value) => {
      const job = value as {
        sourceUrl: string
        title: string
        company: string
        city: string
        salary: string
        experience?: string
        degree?: string
        description: string
        publishStatus?: string
        postedAt?: string | null
        hrActiveAt?: string | null
        hrActiveLabel?: string | null
        skills?: string[]
        benefits?: string[]
        recruiterName?: string | null
        recruiterTitle?: string | null
      }
      const keySource = job.sourceUrl || `${job.title}|${job.company}`
      return {
        sourceKey: `boss-${createHash('sha256').update(keySource).digest('base64url').slice(0, 32)}`,
        title: job.title,
        company: job.company,
        city: job.city,
        salary: job.salary,
        experience: job.experience,
        degree: job.degree,
        description: job.description,
        sourceUrl: job.sourceUrl,
        ...(job.publishStatus !== undefined ? { publishStatus: job.publishStatus } : {}),
        ...(job.postedAt !== undefined ? { postedAt: job.postedAt } : {}),
        ...(job.hrActiveAt !== undefined ? { hrActiveAt: job.hrActiveAt } : {}),
        ...(job.hrActiveLabel !== undefined ? { hrActiveLabel: job.hrActiveLabel } : {}),
        ...(job.skills !== undefined ? { skills: job.skills } : {}),
        ...(job.benefits !== undefined ? { benefits: job.benefits } : {}),
        ...(job.recruiterName !== undefined ? { recruiterName: job.recruiterName } : {}),
        ...(job.recruiterTitle !== undefined ? { recruiterTitle: job.recruiterTitle } : {})
      }
    })
    return {
      jobs,
      warnings: ['仅处理用户本机主动打开的 BOSS 直聘职位页面，服务端未抓取招聘平台']
    }
  }
}
