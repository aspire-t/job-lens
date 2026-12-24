import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { parseStoredList } from '@/lib/job-fields'
import { buildInsightPrompt, computeJobInsights } from '@/lib/insights'
import { InsightsView } from '@/components/insights/insights-view'

export default async function InsightsPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')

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
      skills: true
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
  const prompt = buildInsightPrompt(insights)

  return <InsightsView insights={insights} prompt={prompt} />
}
