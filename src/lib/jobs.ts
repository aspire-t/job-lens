import type { Job, MatchResult, WatchlistItem } from '@prisma/client'
import { normalizePublishStatus } from '@/lib/freshness'
import { parseStoredList } from '@/lib/job-fields'
import type { JobView } from '@/types/job'

type JobWithRelations = Job & { matches: MatchResult[]; watchlist: WatchlistItem[] }

export function serializeJob(job: JobWithRelations): JobView {
  const latest = job.matches[0]
  return {
    id: job.id,
    title: job.title,
    company: job.company,
    city: job.city,
    salaryMin: job.salaryMin,
    salaryMax: job.salaryMax,
    experience: job.experience,
    degree: job.degree,
    skills: parseStoredList(job.skills),
    benefits: parseStoredList(job.benefits),
    recruiterName: job.recruiterName ?? null,
    recruiterTitle: job.recruiterTitle ?? null,
    description: job.description,
    sourceUrl: job.sourceUrl,
    source: job.source as JobView['source'],
    rawHash: job.rawHash,
    publishStatus: normalizePublishStatus(job.publishStatus),
    postedAt: job.postedAt?.toISOString() ?? null,
    hrActiveAt: job.hrActiveAt?.toISOString() ?? null,
    hrActiveLabel: job.hrActiveLabel ?? null,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
    expiresAt: job.expiresAt.toISOString(),
    score: latest?.score ?? null,
    reasons: latest?.reasons ? latest.reasons.split('；').filter(Boolean) : [],
    watched: job.watchlist.length > 0
  }
}
