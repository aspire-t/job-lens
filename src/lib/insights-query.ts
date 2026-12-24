import { db } from '@/lib/db'
import { parseStoredList } from '@/lib/job-fields'
import { computeJobInsights, type JobInsights } from '@/lib/insights'

export const INSIGHT_JOB_SELECT = {
  title: true,
  company: true,
  city: true,
  experience: true,
  degree: true,
  description: true,
  salaryMin: true,
  salaryMax: true,
  skills: true
} as const

export async function loadUserJobInsights(userId: string): Promise<JobInsights> {
  const jobs = await db.job.findMany({
    where: { userId, expiresAt: { gt: new Date() } },
    select: INSIGHT_JOB_SELECT
  })
  return computeJobInsights(jobs.map((job) => ({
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
}
