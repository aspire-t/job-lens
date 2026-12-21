import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { matchJob } from '@/lib/matching'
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

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })
  const matches = await db.matchResult.findMany({
    where: { userId: user.id },
    include: { job: true },
    orderBy: { score: 'desc' },
    take: 200
  })
  return NextResponse.json({ matches })
}

export async function POST() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })
  const record = await db.preference.findUnique({ where: { userId: user.id } })
  if (!record) return NextResponse.json({ error: '请先保存偏好' }, { status: 400 })
  const preference = parsePreference(record)
  const jobs = await db.job.findMany({ where: { userId: user.id, expiresAt: { gt: new Date() } } })
  let updated = 0
  for (const job of jobs) {
    const result = await matchJob({
      title: job.title,
      company: job.company,
      city: job.city,
      salaryMin: job.salaryMin,
      description: job.description
    }, preference)
    await db.matchResult.upsert({
      where: { userId_jobId: { userId: user.id, jobId: job.id } },
      update: { score: result.score, reasons: result.reasons.join('；') },
      create: { userId: user.id, jobId: job.id, score: result.score, reasons: result.reasons.join('；') }
    })
    updated += 1
  }
  return NextResponse.json({ updated })
}
