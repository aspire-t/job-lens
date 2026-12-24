import { getRetentionDate } from '@/lib/compliance'
import { db } from '@/lib/db'
import { hashRaw } from '@/lib/dedupe'
import { logger } from '@/lib/logger'
import { matchJob } from '@/lib/matching'
import { getConnector } from '@/lib/connectors/registry'
import { normalizeDateString, normalizeHrActiveLabel, normalizePublishStatus } from '@/lib/freshness'
import { normalizeOptionalText, normalizeStringList, serializeStoredList } from '@/lib/job-fields'
import { normalizeCity, parseDegree, parseExperience, parseSalary } from '@/lib/normalize'
import type { PreferenceView } from '@/types/job'

export type BossJobInput = {
  sourceUrl: string
  title: string
  company: string
  city: string
  salary: string
  description: string
  experience?: string
  degree?: string
  publishStatus?: 'new' | 'recruiting' | 'unknown'
  postedAt?: string | null
  hrActiveAt?: string | null
  hrActiveLabel?: string | null
  skills?: string[]
  benefits?: string[]
  recruiterName?: string | null
  recruiterTitle?: string | null
  confirmed: true
}

export type BossImportOutcome = {
  status: 'imported' | 'duplicate' | 'error'
  jobId: string | null
  score: number | null
  error?: string
  warnings: string[]
}

export type BossImportSummary = {
  results: BossImportOutcome[]
  warnings: string[]
  counts: { imported: number; duplicate: number; failed: number }
}

type PreferenceRecord = {
  keywords: string
  cities: string
  skills: string
  salaryMin: number | null
  experience: string | null
  degree: string | null
  weights: string
}

function defaultPreference(): PreferenceView {
  return {
    keywords: [], cities: [], skills: [], salaryMin: null, experience: '', degree: '',
    weights: { keyword: 0.35, city: 0.2, salary: 0.2, skill: 0.25 }
  }
}

function toPreference(record: PreferenceRecord): PreferenceView {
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

async function loadPreference(userId: string): Promise<PreferenceView> {
  const record = await db.preference.findUnique({ where: { userId } })
  if (!record) return defaultPreference()
  try {
    return toPreference(record as PreferenceRecord)
  } catch {
    return defaultPreference()
  }
}

export function isBossUrl(value: string) {
  try {
    const url = new URL(value)
    return url.hostname === 'zhipin.com' || url.hostname.endsWith('.zhipin.com')
  } catch {
    return false
  }
}

export async function importBossJobs(userId: string, items: BossJobInput[]): Promise<BossImportSummary> {
  const connector = getConnector('boss-zhipin')
  if (!connector) throw new Error('BOSS 连接器不存在')

  const preference = await loadPreference(userId)
  const results: BossImportOutcome[] = []
  const warningSet = new Set<string>()
  let imported = 0
  let duplicate = 0
  let failed = 0

  for (const item of items) {
    try {
      const collected = await connector.collect(item, { userId, enabled: true, bossConsent: item.confirmed })
      collected.warnings.forEach((warning) => warningSet.add(warning))
      const raw = collected.jobs[0]
      if (!raw) {
        failed += 1
        results.push({ status: 'error', jobId: null, score: null, error: '用户未确认当前岗位导入', warnings: collected.warnings })
        continue
      }

      const sourceKey = raw.sourceKey
      const existing = await db.job.findUnique({
        where: { userId_source_sourceKey: { userId, source: 'boss-zhipin', sourceKey } },
        select: { id: true }
      })
      const salary = parseSalary(raw.salary)
      const match = await matchJob({
        title: raw.title,
        company: raw.company,
        city: normalizeCity(raw.city),
        salaryMin: salary.min,
        description: raw.description
      }, preference)

      const incomingStatus = normalizePublishStatus(raw.publishStatus)
      const incomingPostedAt = normalizeDateString(raw.postedAt)
      const incomingHrActiveAt = normalizeDateString(raw.hrActiveAt)
      const incomingHrActiveLabel = normalizeHrActiveLabel(raw.hrActiveLabel)
      const incomingSkills = normalizeStringList(raw.skills)
      const incomingBenefits = normalizeStringList(raw.benefits)
      const incomingRecruiterName = normalizeOptionalText(raw.recruiterName)
      const incomingRecruiterTitle = normalizeOptionalText(raw.recruiterTitle)
      const baseJobData = {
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
        expiresAt: getRetentionDate(),
        skills: serializeStoredList(incomingSkills),
        benefits: serializeStoredList(incomingBenefits),
        recruiterName: incomingRecruiterName,
        recruiterTitle: incomingRecruiterTitle
      }
      const { skills, benefits, recruiterName, recruiterTitle, ...stableJobData } = baseJobData
      const updateDetails: Partial<Pick<typeof baseJobData, 'skills' | 'benefits' | 'recruiterName' | 'recruiterTitle'>> = {}
      if (incomingSkills.length > 0) updateDetails.skills = skills
      if (incomingBenefits.length > 0) updateDetails.benefits = benefits
      if (incomingRecruiterName !== null) updateDetails.recruiterName = recruiterName
      if (incomingRecruiterTitle !== null) updateDetails.recruiterTitle = recruiterTitle
      const createFreshness = {
        publishStatus: incomingStatus,
        postedAt: incomingPostedAt ? new Date(incomingPostedAt) : null,
        hrActiveAt: incomingHrActiveAt ? new Date(incomingHrActiveAt) : null,
        hrActiveLabel: incomingHrActiveLabel
      }
      const updateFreshness: Record<string, unknown> = {}
      if (incomingStatus !== 'unknown') updateFreshness.publishStatus = incomingStatus
      if (incomingPostedAt) updateFreshness.postedAt = new Date(incomingPostedAt)
      if (incomingHrActiveAt) updateFreshness.hrActiveAt = new Date(incomingHrActiveAt)
      if (incomingHrActiveLabel) updateFreshness.hrActiveLabel = incomingHrActiveLabel
      const job = await db.job.upsert({
        where: { userId_source_sourceKey: { userId, source: 'boss-zhipin', sourceKey } },
        update: { ...stableJobData, ...updateFreshness, ...updateDetails },
        create: { userId, source: 'boss-zhipin', sourceKey, ...baseJobData, ...createFreshness }
      })
      await db.matchResult.upsert({
        where: { userId_jobId: { userId, jobId: job.id } },
        update: { score: match.score, reasons: match.reasons.join('；') },
        create: { userId, jobId: job.id, score: match.score, reasons: match.reasons.join('；') }
      })

      logger.info('job_imported', {
        userId, jobId: job.id, source: 'boss-zhipin', score: match.score, batch: items.length > 1
      })
      const status = existing ? 'duplicate' : 'imported'
      if (existing) duplicate += 1
      else imported += 1
      results.push({ status, jobId: job.id, score: match.score, warnings: collected.warnings })
    } catch (error) {
      failed += 1
      logger.error('boss_import_failed', {
        userId,
        code: 'import_failed',
        message: error instanceof Error ? error.message.slice(0, 120) : 'unknown'
      })
      results.push({ status: 'error', jobId: null, score: null, error: '岗位导入失败', warnings: [] })
    }
  }

  return { results, warnings: [...warningSet], counts: { imported, duplicate, failed } }
}

export async function importBossJob(userId: string, item: BossJobInput) {
  const summary = await importBossJobs(userId, [item])
  return { result: summary.results[0], warnings: summary.warnings }
}
