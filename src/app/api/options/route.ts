import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { buildOptions } from '@/lib/options'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })
  const [jobs, preference] = await Promise.all([
    db.job.findMany({
      where: { userId: user.id, expiresAt: { gt: new Date() } },
      select: {
        title: true, company: true, city: true, experience: true, degree: true,
        description: true, source: true, salaryMin: true, salaryMax: true
      }
    }),
    db.preference.findUnique({ where: { userId: user.id } })
  ])
  const options = buildOptions(jobs, preference ? {
    keywords: preference.keywords.split(','),
    cities: preference.cities.split(','),
    skills: preference.skills.split(',')
  } : {})
  return NextResponse.json({ options })
}
