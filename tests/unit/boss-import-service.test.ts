import { beforeEach, describe, expect, it, vi } from 'vitest'
import { importBossJobs, isBossUrl } from '@/lib/imports/boss'
import { serializeJob } from '@/lib/jobs'
import { bossImportSchema } from '@/lib/validation'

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

const baseJob = {
  id: 'job-1',
  userId: 'user-1',
  source: 'boss-zhipin',
  sourceKey: 'boss-1',
  title: '前端工程师',
  company: '星环科技',
  city: '上海',
  salaryMin: 25,
  salaryMax: 40,
  experience: '3-5年',
  degree: '本科',
  description: '负责前端架构与组件建设，熟悉 React 与 TypeScript。',
  sourceUrl: 'https://www.zhipin.com/job_detail/a.html',
  rawHash: 'hash',
  publishStatus: 'unknown',
  postedAt: null as Date | null,
  hrActiveAt: null as Date | null,
  hrActiveLabel: null as string | null,
  skills: JSON.stringify(['React', 'TypeScript']),
  benefits: JSON.stringify(['五险一金']),
  recruiterName: '王经理',
  recruiterTitle: '招聘经理',
  createdAt: new Date('2026-12-23T00:00:00.000Z'),
  updatedAt: new Date('2026-12-23T00:00:00.000Z'),
  expiresAt: new Date('2027-01-22T00:00:00.000Z'),
  matches: [],
  watchlist: []
}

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

  it('保存新鲜度字段并默认未知', async () => {
    await importBossJobs('user-1', [{ ...items[0], publishStatus: 'new', hrActiveLabel: '3日内活跃' }])
    const create = mocks.jobUpsert.mock.calls[0][0].create
    expect(create.publishStatus).toBe('new')
    expect(create.postedAt).toBeNull()
    expect(create.hrActiveLabel).toBe('3日内活跃')
  })

  it('重复导入时未知状态不覆盖已知状态', async () => {
    mocks.findUnique.mockResolvedValueOnce({
      id: 'existing',
      publishStatus: 'new',
      postedAt: new Date('2026-12-20T00:00:00.000Z'),
      hrActiveAt: null,
      hrActiveLabel: '刚刚活跃'
    })
    await importBossJobs('user-1', [items[0]])
    const update = mocks.jobUpsert.mock.calls[0][0].update
    expect(update).not.toHaveProperty('publishStatus')
    expect(update).not.toHaveProperty('hrActiveLabel')
    expect(update).not.toHaveProperty('postedAt')
  })

  it('并发导入时不用旧快照覆盖数据库中的已知新鲜度', async () => {
    let stored = {
      publishStatus: 'unknown',
      postedAt: null as Date | null,
      hrActiveAt: null as Date | null,
      hrActiveLabel: null as string | null
    }
    mocks.findUnique.mockResolvedValueOnce({
      id: 'existing',
      ...stored
    })
    mocks.matchJob.mockImplementationOnce(async () => {
      stored = {
        publishStatus: 'new',
        postedAt: new Date('2026-12-20T00:00:00.000Z'),
        hrActiveAt: null,
        hrActiveLabel: '刚刚活跃'
      }
      return { score: 80, reasons: ['匹配'] }
    })
    mocks.jobUpsert.mockImplementationOnce(async ({ update }: { update: Record<string, unknown> }) => {
      stored = { ...stored, ...update } as typeof stored
      return { id: 'existing' }
    })
    await importBossJobs('user-1', [items[0]])
    expect(stored.publishStatus).toBe('new')
    expect(stored.hrActiveLabel).toBe('刚刚活跃')
    expect(stored.postedAt?.toISOString()).toBe('2026-12-20T00:00:00.000Z')
  })

  it('首次导入持久化技能、福利与招聘者并可在查询视图读取', async () => {
    await importBossJobs('user-1', [{
      ...items[0],
      skills: [' React ', 'TypeScript', 'React', ''],
      benefits: ['五险一金', '带薪年假'],
      recruiterName: '  王经理  ',
      recruiterTitle: ' 招聘经理 '
    }])
    const create = mocks.jobUpsert.mock.calls[0][0].create
    expect(create.skills).toBe(JSON.stringify(['React', 'TypeScript']))
    expect(create.benefits).toBe(JSON.stringify(['五险一金', '带薪年假']))
    expect(create.recruiterName).toBe('王经理')
    expect(create.recruiterTitle).toBe('招聘经理')

    const view = serializeJob({
      ...baseJob,
      skills: create.skills,
      benefits: create.benefits,
      recruiterName: create.recruiterName,
      recruiterTitle: create.recruiterTitle
    })
    expect(view.skills).toEqual(['React', 'TypeScript'])
    expect(view.benefits).toEqual(['五险一金', '带薪年假'])
    expect(view.recruiterName).toBe('王经理')
    expect(view.recruiterTitle).toBe('招聘经理')
  })

  it('首次导入缺少可见字段时存为 null 且视图返回空值', async () => {
    await importBossJobs('user-1', [items[0]])
    const create = mocks.jobUpsert.mock.calls[0][0].create
    expect(create.skills).toBeNull()
    expect(create.benefits).toBeNull()
    expect(create.recruiterName).toBeNull()
    expect(create.recruiterTitle).toBeNull()

    const view = serializeJob({ ...baseJob, skills: null, benefits: null, recruiterName: null, recruiterTitle: null })
    expect(view.skills).toEqual([])
    expect(view.benefits).toEqual([])
    expect(view.recruiterName).toBeNull()
    expect(view.recruiterTitle).toBeNull()

    const legacy = { ...baseJob } as Record<string, unknown>
    delete legacy.skills
    delete legacy.benefits
    delete legacy.recruiterName
    delete legacy.recruiterTitle
    const legacyView = serializeJob(legacy as never)
    expect(legacyView.skills).toEqual([])
    expect(legacyView.benefits).toEqual([])
    expect(legacyView.recruiterName).toBeNull()
    expect(legacyView.recruiterTitle).toBeNull()
  })

  it('重复导入时缺失或空白的新字段保留原值，非空新值才更新', async () => {
    let stored: Record<string, unknown> = {
      id: 'existing',
      skills: JSON.stringify(['React']),
      benefits: JSON.stringify(['五险一金']),
      recruiterName: '王经理',
      recruiterTitle: '招聘经理'
    }
    const persistExisting = async ({ update }: { update: Record<string, unknown> }) => {
      stored = { ...stored, ...update }
      return { id: 'existing' }
    }

    mocks.findUnique.mockResolvedValueOnce(stored)
    mocks.jobUpsert.mockImplementationOnce(persistExisting)
    await importBossJobs('user-1', [items[0]])
    expect(mocks.jobUpsert.mock.calls[0][0].update).not.toHaveProperty('skills')
    expect(mocks.jobUpsert.mock.calls[0][0].update).not.toHaveProperty('benefits')
    expect(mocks.jobUpsert.mock.calls[0][0].update).not.toHaveProperty('recruiterName')
    expect(mocks.jobUpsert.mock.calls[0][0].update).not.toHaveProperty('recruiterTitle')
    expect(stored).toMatchObject({
      skills: JSON.stringify(['React']),
      benefits: JSON.stringify(['五险一金']),
      recruiterName: '王经理',
      recruiterTitle: '招聘经理'
    })

    mocks.findUnique.mockResolvedValueOnce(stored)
    mocks.jobUpsert.mockImplementationOnce(persistExisting)
    await importBossJobs('user-1', [{
      ...items[0],
      skills: ['', '  ', 123 as unknown as string],
      benefits: [],
      recruiterName: '   ',
      recruiterTitle: ''
    }])
    expect(mocks.jobUpsert.mock.calls[1][0].update).not.toHaveProperty('skills')
    expect(mocks.jobUpsert.mock.calls[1][0].update).not.toHaveProperty('benefits')
    expect(mocks.jobUpsert.mock.calls[1][0].update).not.toHaveProperty('recruiterName')
    expect(mocks.jobUpsert.mock.calls[1][0].update).not.toHaveProperty('recruiterTitle')
    expect(stored).toMatchObject({
      skills: JSON.stringify(['React']),
      benefits: JSON.stringify(['五险一金']),
      recruiterName: '王经理',
      recruiterTitle: '招聘经理'
    })

    mocks.findUnique.mockResolvedValueOnce(stored)
    mocks.jobUpsert.mockImplementationOnce(persistExisting)
    await importBossJobs('user-1', [{
      ...items[0],
      skills: ['TypeScript', 'Next.js'],
      benefits: ['补充医疗'],
      recruiterName: ' 李经理 ',
      recruiterTitle: ' HRBP '
    }])
    expect(mocks.jobUpsert.mock.calls[2][0].update).toMatchObject({
      skills: JSON.stringify(['TypeScript', 'Next.js']),
      benefits: JSON.stringify(['补充医疗']),
      recruiterName: '李经理',
      recruiterTitle: 'HRBP'
    })
    expect(stored).toMatchObject({
      skills: JSON.stringify(['TypeScript', 'Next.js']),
      benefits: JSON.stringify(['补充医疗']),
      recruiterName: '李经理',
      recruiterTitle: 'HRBP'
    })
  })

  it('重复导入时未知/占位新字段不会覆盖已有已知值', async () => {
    let stored: Record<string, unknown> = {
      id: 'existing',
      skills: JSON.stringify(['React']),
      benefits: JSON.stringify(['五险一金']),
      recruiterName: '王经理',
      recruiterTitle: '招聘经理'
    }
    const persistExisting = async ({ update }: { update: Record<string, unknown> }) => {
      stored = { ...stored, ...update }
      return { id: 'existing' }
    }

    mocks.findUnique.mockResolvedValueOnce(stored)
    mocks.jobUpsert.mockImplementationOnce(persistExisting)
    await importBossJobs('user-1', [{
      ...items[0],
      skills: ['未知', '招聘者', '暂无'],
      benefits: ['未注明', '暂无数据'],
      recruiterName: '未知',
      recruiterTitle: '招聘者'
    }])
    expect(mocks.jobUpsert.mock.calls[0][0].update).not.toHaveProperty('skills')
    expect(mocks.jobUpsert.mock.calls[0][0].update).not.toHaveProperty('benefits')
    expect(mocks.jobUpsert.mock.calls[0][0].update).not.toHaveProperty('recruiterName')
    expect(mocks.jobUpsert.mock.calls[0][0].update).not.toHaveProperty('recruiterTitle')
    expect(stored).toMatchObject({
      skills: JSON.stringify(['React']),
      benefits: JSON.stringify(['五险一金']),
      recruiterName: '王经理',
      recruiterTitle: '招聘经理'
    })

    mocks.findUnique.mockResolvedValueOnce(stored)
    mocks.jobUpsert.mockImplementationOnce(persistExisting)
    await importBossJobs('user-1', [{
      ...items[0],
      skills: ['未知', 'TypeScript'],
      benefits: ['暂无', '补充医疗'],
      recruiterName: '李经理',
      recruiterTitle: 'HRBP'
    }])
    expect(mocks.jobUpsert.mock.calls[1][0].update).toMatchObject({
      skills: JSON.stringify(['TypeScript']),
      benefits: JSON.stringify(['补充医疗']),
      recruiterName: '李经理',
      recruiterTitle: 'HRBP'
    })
  })
})

describe('BOSS 导入字段校验', () => {
  const base = {
    sourceUrl: 'https://www.zhipin.com/job_detail/a.html',
    title: '前端工程师',
    company: '星环科技',
    city: '上海',
    salary: '25-40K',
    description: '负责前端架构与组件建设，熟悉 React 与 TypeScript。',
    confirmed: true as const
  }

  it('接受技能、福利与招聘者字段以及空的招聘者字段', () => {
    const parsed = bossImportSchema.safeParse({
      ...base,
      skills: ['React', 'TypeScript'],
      benefits: ['五险一金'],
      recruiterName: null,
      recruiterTitle: '招聘经理'
    })
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data.skills).toEqual(['React', 'TypeScript'])
      expect(parsed.data.benefits).toEqual(['五险一金'])
      expect(parsed.data.recruiterName).toBeNull()
      expect(parsed.data.recruiterTitle).toBe('招聘经理')
    }
  })

  it('拒绝超过 30 项、单项超过 40 字与招聘者超过 50 字', () => {
    expect(bossImportSchema.safeParse({
      ...base,
      skills: Array.from({ length: 31 }, (_, index) => `技能${index}`)
    }).success).toBe(false)
    expect(bossImportSchema.safeParse({
      ...base,
      benefits: Array.from({ length: 31 }, (_, index) => `福利${index}`)
    }).success).toBe(false)
    expect(bossImportSchema.safeParse({ ...base, skills: ['x'.repeat(41)] }).success).toBe(false)
    expect(bossImportSchema.safeParse({ ...base, benefits: ['x'.repeat(41)] }).success).toBe(false)
    expect(bossImportSchema.safeParse({ ...base, recruiterName: 'x'.repeat(51) }).success).toBe(false)
    expect(bossImportSchema.safeParse({ ...base, recruiterTitle: 'x'.repeat(51) }).success).toBe(false)
  })
})
