import { parseFreshnessParts, type FreshnessFields, type PublishStatus } from '../../../src/lib/freshness'

export type JobQualityReason =
  | 'publish_too_old'
  | 'publish_unknown'
  | 'recruiter_inactive'
  | 'recruiter_unknown'

export type QualityCandidate = Partial<FreshnessFields> & {
  rawText?: string
  description?: string
}

export type QualityAssessment = {
  ok: boolean
  reason: JobQualityReason | null
  publishStatus: PublishStatus
  postedAt: string | null
  hrActiveLabel: string | null
}

const ACTIVE_DAYS = 3
const MAX_PUBLISH_AGE_DAYS = 30

export function isRecruiterActiveWithin(
  label: string | null | undefined,
  days: number = ACTIVE_DAYS
): boolean {
  const value = (label ?? '').replace(/\s+/g, '').trim()
  if (!value) return false
  if (value === '在线' || value === '刚刚活跃' || value === '今日活跃' || value === '昨日活跃') {
    return true
  }
  const match = /^(\d+)(?:日|天)内活跃$/.exec(value)
  if (!match) return false
  const count = Number(match[1])
  return Number.isFinite(count) && count >= 0 && count <= days
}

function effectiveFreshness(job: QualityCandidate) {
  const text = job.rawText || job.description || ''
  const parsed = parseFreshnessParts({ statusText: text, hrText: text })
  const publishStatus: PublishStatus =
    job.publishStatus && job.publishStatus !== 'unknown'
      ? job.publishStatus
      : parsed.publishStatus
  return {
    publishStatus,
    postedAt: job.postedAt ?? parsed.postedAt ?? null,
    hrActiveLabel: job.hrActiveLabel ?? parsed.hrActiveLabel ?? null
  }
}

function publishAssessment(
  status: PublishStatus,
  postedAt: string | null,
  now: Date
): { ok: boolean; reason: JobQualityReason | null } {
  if (postedAt) {
    const timestamp = Date.parse(postedAt)
    if (!Number.isNaN(timestamp)) {
      const ageMs = now.getTime() - timestamp
      if (ageMs > MAX_PUBLISH_AGE_DAYS * 24 * 60 * 60 * 1000) {
        return { ok: false, reason: 'publish_too_old' }
      }
      return { ok: true, reason: null }
    }
  }
  if (status === 'new') return { ok: true, reason: null }
  if (status === 'recruiting') return { ok: false, reason: 'publish_too_old' }
  return { ok: false, reason: 'publish_unknown' }
}

export function assessJobQuality(
  job: QualityCandidate,
  now: Date = new Date()
): QualityAssessment {
  const freshness = effectiveFreshness(job)
  const publish = publishAssessment(freshness.publishStatus, freshness.postedAt, now)
  const active = isRecruiterActiveWithin(freshness.hrActiveLabel)
  const reason = !publish.ok
    ? publish.reason
    : active
      ? null
      : freshness.hrActiveLabel
        ? 'recruiter_inactive'
        : 'recruiter_unknown'
  return {
    ok: reason === null,
    reason,
    publishStatus: freshness.publishStatus,
    postedAt: freshness.postedAt,
    hrActiveLabel: freshness.hrActiveLabel
  }
}

export function isDefinitiveQualityRejection(reason: JobQualityReason | null): boolean {
  return reason === 'publish_too_old' || reason === 'recruiter_inactive'
}

// 详情补齐前只拦截已经明确过期的岗位；字段缺失时交给详情 API/详情页补全后再严格判定。
export function couldPassJobQuality(
  job: QualityCandidate,
  now: Date = new Date()
): boolean {
  const freshness = effectiveFreshness(job)
  if (freshness.postedAt) {
    const timestamp = Date.parse(freshness.postedAt)
    if (!Number.isNaN(timestamp) &&
      now.getTime() - timestamp > MAX_PUBLISH_AGE_DAYS * 24 * 60 * 60 * 1000) {
      return false
    }
  } else if (freshness.publishStatus === 'recruiting') {
    return false
  }
  if (freshness.hrActiveLabel && !isRecruiterActiveWithin(freshness.hrActiveLabel)) {
    return false
  }
  return true
}
