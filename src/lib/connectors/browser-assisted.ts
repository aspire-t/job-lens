import type { CollectResult, RawJob, SourceConnector } from './types'

export const browserAssistedConnector: SourceConnector = {
  id: 'browser-assisted',
  label: '本机辅助导入',
  isEnabled: (ctx) => ctx.enabled && Boolean(ctx.browserConsent),
  async collect(input: unknown, ctx: CollectContextLike): Promise<CollectResult> {
    if (!this.isEnabled(ctx)) {
      return { jobs: [], warnings: ['本机辅助导入未启用，或用户未确认主动触发'] }
    }
    const job = input as RawJob
    return {
      jobs: [{
        sourceKey: `browser-${Buffer.from(`${job.sourceUrl ?? job.title}${job.company}`).toString('base64url').slice(0, 24)}`,
        title: job.title,
        company: job.company,
        city: job.city,
        salary: job.salary,
        experience: job.experience,
        degree: job.degree,
        description: job.description,
        sourceUrl: job.sourceUrl
      }],
      warnings: ['仅处理用户主动展示的当前页面内容，未访问其他页面']
    }
  }
}

type CollectContextLike = Parameters<SourceConnector['collect']>[1]
