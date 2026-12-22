import { beforeEach, describe, expect, it, vi } from 'vitest'
import { importBossJobs, isBossUrl } from '@/lib/imports/boss'

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  jobUpsert: vi.fn(),
  matchUpsert: vi.fn(),
  preferenceFind: vi.fn(),
  matchJob: vi.fn()
}))

vi.mock('@/lib/db', () => ({
  db: {
    preference: { findUnique: mocks.preferenceFind },
    job: { findUnique: mocks.findUnique, upsert: mocks.jobUpsert },
    matchResult: { upsert: mocks.matchUpsert }
  }
}))

vi.mock('@/lib/matching', () => ({ matchJob: mocks.matchJob }))

const items = [
  {
    sourceUrl: 'https://www.zhipin.com/job_detail/a.html',
    title: '前端工程师',
    company: '星环科技',
    city: '上海',
    salary: '25-40K',
    description: '负责前端架构与组件建设，熟悉 React 与 TypeScript。',
    confirmed: true as const
  },
  {
    sourceUrl: 'https://www.zhipin.com/job_detail/b.html',
    title: '后端工程师',
    company: '星环科技',
    city: '上海',
    salary: '30-50K',
    description: '负责服务端架构与组件建设，熟悉 Node.js 与 PostgreSQL。',
    confirmed: true as const
  }
]

describe('BOSS 导入服务', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.preferenceFind.mockResolvedValue(null)
    mocks.findUnique.mockResolvedValue(null)
    mocks.jobUpsert.mockImplementation(async ({ create }: { create: { sourceKey: string } }) => ({ id: create.sourceKey }))
    mocks.matchUpsert.mockResolvedValue({})
    mocks.matchJob.mockResolvedValue({ score: 80, reasons: ['匹配'] })
  })

  it('只接受 BOSS 直聘域名', () => {
    expect(isBossUrl('https://www.zhipin.com/job_detail/a.html')).toBe(true)
    expect(isBossUrl('https://zhipin.com.evil.example/a.html')).toBe(false)
  })

  it('批量导入一次读取偏好并逐条落库', async () => {
    const summary = await importBossJobs('user-1', items)
    expect(summary.counts).toEqual({ imported: 2, duplicate: 0, failed: 0 })
    expect(mocks.preferenceFind).toHaveBeenCalledTimes(1)
    expect(mocks.jobUpsert).toHaveBeenCalledTimes(2)
    expect(mocks.matchUpsert).toHaveBeenCalledTimes(2)
  })

  it('识别重复岗位并返回逐项状态', async () => {
    mocks.findUnique.mockResolvedValueOnce({ id: 'existing' }).mockResolvedValueOnce(null)
    const summary = await importBossJobs('user-1', items)
    expect(summary.counts).toEqual({ imported: 1, duplicate: 1, failed: 0 })
    expect(summary.results.map((result: { status: string }) => result.status)).toEqual(['duplicate', 'imported'])
  })
})
