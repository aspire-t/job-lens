import { z } from 'zod'

export const loginSchema = z.object({
  email: z.string().email('请输入有效邮箱'),
  inviteCode: z.string().min(6, '请输入邀请码')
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

export const watchlistSchema = z.object({
  jobId: z.string().min(1),
  note: z.string().max(300).optional().or(z.literal(''))
})

export const browserImportSchema = z.object({
  title: z.string().min(1),
  company: z.string().min(1),
  city: z.string().min(1),
  salary: z.string().min(1),
  description: z.string().min(20),
  sourceUrl: z.string().url().optional().or(z.literal(''))
})

export const bossImportSchema = browserImportSchema.extend({
  sourceUrl: z.string().url('请输入有效的 BOSS 直聘职位链接'),
  experience: z.string().max(50).optional(),
  degree: z.string().max(50).optional(),
  confirmed: z.literal(true, { errorMap: () => ({ message: '请确认你主动触发了本次导入' }) })
})

export const bossBatchImportSchema = z.object({
  items: z.array(bossImportSchema).min(1, '请至少提供一条岗位').max(30, '单批次最多导入 30 条岗位'),
  confirmed: z.literal(true, { errorMap: () => ({ message: '请确认你主动触发了本次批量导入' }) })
})
