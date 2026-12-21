import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { hashRaw } from '@/lib/dedupe'
import { getRetentionDate } from '@/lib/compliance'
import { logger } from '@/lib/logger'
import { matchJob } from '@/lib/matching'
import { getConnector } from '@/lib/connectors/registry'
import { normalizeCity, parseDegree, parseExperience, parseSalary, normalizeText } from '@/lib/normalize'
import { importSchema } from '@/lib/validation'
import type { PreferenceView } from '@/types/job'

function defaultPreference(): PreferenceView {
  return { keywords: [], cities: [], salaryMin: null, experience: '', degree: '', skills: [], weights: { keyword: 0.35, city: 0.2, salary: 0.2, skill: 0.25 } }
}

function toPreference(value: { keywords: string; cities: string; skills: string; salaryMin: number | null; experience: string | null; degree: string | null; weights: string }): PreferenceView {
  const weights = JSON.parse(value.weights) as PreferenceView['weights']
  return {
    keywords: value.keywords.split(',').map((item) => item.trim()).filter(Boolean),
    cities: value.cities.split(',').map((item) => item.trim()).filter(Boolean),
    skills: value.skills.split(',').map((item) => item.trim()).filter(Boolean),
    salaryMin: value.salaryMin,
    experience: value.experience ?? '',
    degree: value.degree ?? '',
    weights
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })
  const body = await request.json()
  const parsed = importSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? '输入无效' }, { status: 400 })

  const connector = getConnector('manual')
  if (!connector) return NextResponse.json({ error: '连接器不存在' }, { status: 500 })
  const collected = await connector.collect(parsed.data, { userId: user.id, enabled: true })
  const raw = collected.jobs[0]
  if (!raw) return NextResponse.json({ error: '未能解析岗位' }, { status: 422 })

  const salary = parseSalary(raw.salary)
  const preferenceRecord = await db.preference.findUnique({ where: { userId: user.id } })
  const preference = preferenceRecord ? toPreference(preferenceRecord) : defaultPreference()
  const match = await matchJob({
    title: raw.title,
    company: raw.company,
    city: normalizeCity(raw.city),
    salaryMin: salary.min,
    description: raw.description
  }, preference)

  const job = await db.job.upsert({
    where: { userId_source_sourceKey: { userId: user.id, source: 'manual', sourceKey: raw.sourceKey } },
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
      source: 'manual',
      sourceKey: raw.sourceKey,
      title: raw.title,
      company: raw.company,
      city: normalizeCity(raw.city),
      salaryMin: salary.min,
      salaryMax: salary.max,
      experience: parseExperience(raw.experience ?? ''),
      degree: parseDegree(raw.degree ?? ''),
      description: normalizeText(raw.description),
      sourceUrl: raw.sourceUrl ?? null,
      rawHash: hashRaw(raw.description),
      expiresAt: getRetentionDate()
    }
  })

  await db.matchResult.upsert({
    where: { userId_jobId: { userId: user.id, jobId: job.id } },
    update: { score: match.score, reasons: match.reasons.join('；') },
    create: { userId: user.id, jobId: job.id, score: match.score, reasons: match.reasons.join('；') }
  })
  await db.notification.create({
    data: { userId: user.id, jobId: job.id, type: 'imported', message: `已导入岗位：${job.title}` }
  })
  logger.info('job_imported', { userId: user.id, jobId: job.id, source: 'manual', score: match.score })
  return NextResponse.json({ jobId: job.id, score: match.score, reasons: match.reasons, warnings: collected.warnings })
}
