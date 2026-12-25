import { z } from 'zod'

export const loginSchema = z.object({
  email: z.string().email('请输入有效邮箱'),
  inviteCode: z.string().optional()
})

export const importSchema = z.object({
  text: z.string().min(20, '请粘贴至少 20 个字符的 JD 内容').max(20000),
  sourceUrl: z.string().url().optional().or(z.literal(''))
})

export const preferenceSchema = z.object({
  keywords: z.string().max(500),
  cities: z.string().max(200),
  salaryMin: z.number().int().min(0).max(300).nullable(),
  experience: z.string().max(50),
  degree: z.string().max(50),
  skills: z.string().max(500),
  weights: z.object({
    keyword: z.number().min(0).max(1),
    city: z.number().min(0).max(1),
    salary: z.number().min(0).max(1),
    skill: z.number().min(0).max(1)
  })
})

export const greetingProfileSchema = z.object({
  targetRole: z.string().trim().max(80, '目标岗位最多 80 个字符'),
  years: z.string().trim().max(30, '工作年限最多 30 个字符'),
  highlights: z.string().trim().max(2000, '个人亮点最多 2000 个字符'),
  projects: z.string().trim().max(2000, '代表项目最多 2000 个字符')
})

export const greetingDraftSchema = z.object({
  content: z.string().trim().min(1, '草稿内容不能为空').max(600, '草稿最多 600 个字符')
})

export const watchlistSchema = z.object({
  jobId: z.string().min(1),
  note: z.string().max(300).optional().or(z.literal(''))
})

export const browserImportSchema = z.object({
  title: z.string().min(1, '缺少职位名称'),
  company: z.string().min(1, '缺少公司名称'),
  city: z.string().min(1, '缺少城市'),
  salary: z.string().min(1, '缺少薪资'),
  description: z.string().min(20, '职位描述至少 20 个字符'),
  sourceUrl: z.string().url().optional().or(z.literal(''))
})

export const bossImportSchema = browserImportSchema.extend({
  sourceUrl: z.string().url('请输入有效的 BOSS 直聘职位链接'),
  experience: z.string().max(50).optional(),
  degree: z.string().max(50).optional(),
  publishStatus: z.enum(['new', 'recruiting', 'unknown']).optional(),
  postedAt: z.string().datetime().nullable().optional(),
  hrActiveAt: z.string().datetime().nullable().optional(),
  hrActiveLabel: z.string().max(50).nullable().optional(),
  skills: z.array(z.string().max(40, '技能标签最多 40 个字符')).max(30, '技能标签最多 30 个').optional(),
  benefits: z.array(z.string().max(40, '福利标签最多 40 个字符')).max(30, '福利标签最多 30 个').optional(),
  recruiterName: z.string().max(50, '招聘者姓名最多 50 个字符').nullable().optional(),
  recruiterTitle: z.string().max(50, '招聘者职位最多 50 个字符').nullable().optional(),
  confirmed: z.literal(true, { errorMap: () => ({ message: '请确认你主动触发了本次导入' }) })
})

export const bossBatchImportSchema = z.object({
  items: z.array(bossImportSchema).min(1, '请至少提供一条岗位').max(30, '单批次最多导入 30 条岗位'),
  confirmed: z.literal(true, { errorMap: () => ({ message: '请确认你主动触发了本次批量导入' }) })
})
