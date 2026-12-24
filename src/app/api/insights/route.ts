import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { parseStoredList } from '@/lib/job-fields'
import { computeJobInsights } from '@/lib/insights'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })

  const jobs = await db.job.findMany({
    where: { userId: user.id, expiresAt: { gt: new Date() } },
    select: {
      title: true,
      company: true,
      city: true,
      experience: true,
      degree: true,
      description: true,
      salaryMin: true,
      salaryMax: true,
      skills: true,
      expiresAt: true
    }
  })

  const insights = computeJobInsights(jobs.map((job) => ({
    title: job.title,
    company: job.company,
    city: job.city,
    experience: job.experience,
    degree: job.degree,
    description: job.description,
    salaryMin: job.salaryMin,
    salaryMax: job.salaryMax,
    skills: parseStoredList(job.skills)
  })))

  return NextResponse.json({ insights })
}
