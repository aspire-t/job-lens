import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { getRetentionDate } from '@/lib/compliance'
import { db } from '@/lib/db'
import { hashRaw } from '@/lib/dedupe'
import { logger } from '@/lib/logger'
import { matchJob } from '@/lib/matching'
import { getConnector } from '@/lib/connectors/registry'
import { normalizeCity, parseDegree, parseExperience, parseSalary } from '@/lib/normalize'
import { bossImportSchema } from '@/lib/validation'
import type { PreferenceView } from '@/types/job'

function parsePreference(record: {
  keywords: string; cities: string; skills: string; salaryMin: number | null; experience: string | null; degree: string | null; weights: string
}): PreferenceView {
  return {
    keywords: record.keywords.split(',').map((item) => item.trim()).filter(Boolean),
    cities: record.cities.split(',').map((item) => item.trim()).filter(Boolean),
    skills: record.skills.split(',').map((item) => item.trim()).filter(Boolean),
    salaryMin: record.salaryMin,
    experience: record.experience ?? '',
    degree: record.degree ?? '',
    weights: JSON.parse(record.weights) as PreferenceView['weights']
  }
}

function isBossUrl(value: string) {
  return value.includes('zhipin.com')
}

export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })
  const body = await request.json()
  const parsed = bossImportSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? '输入无效' }, { status: 400 })
  if (!isBossUrl(parsed.data.sourceUrl)) {
    return NextResponse.json({ error: '仅支持 BOSS 直聘职位链接' }, { status: 400 })
  }

  const connector = getConnector('boss-zhipin')
  if (!connector) return NextResponse.json({ error: '连接器不存在' }, { status: 500 })
  const collected = await connector.collect(parsed.data, {
    userId: user.id,
    enabled: true,
    bossConsent: parsed.data.confirmed
  })
  const raw = collected.jobs[0]
  if (!raw) return NextResponse.json({ error: '用户未确认当前页面导入' }, { status: 422 })

  const salary = parseSalary(raw.salary)
  const preferenceRecord = await db.preference.findUnique({ where: { userId: user.id } })
  const preference: PreferenceView = preferenceRecord ? parsePreference(preferenceRecord) : {
    keywords: [], cities: [], skills: [], salaryMin: null, experience: '', degree: '',
    weights: { keyword: 0.35, city: 0.2, salary: 0.2, skill: 0.25 }
  }
  const result = await matchJob({
    title: raw.title,
    company: raw.company,
    city: normalizeCity(raw.city),
    salaryMin: salary.min,
    description: raw.description
  }, preference)

  const job = await db.job.upsert({
    where: { userId_source_sourceKey: { userId: user.id, source: 'boss-zhipin', sourceKey: raw.sourceKey } },
    update: {
      title: raw.title,
      company: raw.company,
      city: normalizeCity(raw.city),
      salaryMin: salary.min,
      salaryMax: salary.max,
      experience: parseExperience(raw.experience ?? ''),
      degree: parseDegree(raw.degree ?? ''),
      description: raw.description,
      sourceUrl: raw.sourceUrl ?? null,
      rawHash: hashRaw(raw.description),
      expiresAt: getRetentionDate()
    },
    create: {
      userId: user.id,
      source: 'boss-zhipin',
      sourceKey: raw.sourceKey,
      title: raw.title,
      company: raw.company,
      city: normalizeCity(raw.city),
      salaryMin: salary.min,
      salaryMax: salary.max,
      experience: parseExperience(raw.experience ?? ''),
      degree: parseDegree(raw.degree ?? ''),
      description: raw.description,
      sourceUrl: raw.sourceUrl ?? null,
      rawHash: hashRaw(raw.description),
      expiresAt: getRetentionDate()
    }
  })
  await db.matchResult.upsert({
    where: { userId_jobId: { userId: user.id, jobId: job.id } },
    update: { score: result.score, reasons: result.reasons.join('；') },
    create: { userId: user.id, jobId: job.id, score: result.score, reasons: result.reasons.join('；') }
  })
  logger.info('job_imported', { userId: user.id, jobId: job.id, source: 'boss-zhipin', score: result.score })
  return NextResponse.json({ jobId: job.id, score: result.score, warnings: collected.warnings })
}
