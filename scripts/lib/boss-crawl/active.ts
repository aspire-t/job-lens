import { parseFreshnessParts, type FreshnessFields } from '../../../src/lib/freshness'
import type { ActiveJsonResponse } from './cdp'
import type { CapturedJob } from './joblist'
import { BOSS_FILTER_KEYS, resolveBossFilter, type BossCliFilters } from './query'
import { classifyPageState, type PageSignal } from './risk'
import type { JobDetail } from './selectors'

export type BossDetailData = {
  title?: string
  company?: string
  city?: string
  salary?: string
  experience?: string
  degree?: string
  description?: string
  skills?: string[]
  benefits?: string[]
  recruiterName?: string
  recruiterTitle?: string
  activeLabel?: string
  statusLabel?: string
}

export type JobDetailApiResult = {
  code: number | string | null
  message: string
  detail: BossDetailData | null
}

const JOBLIST_API = 'https://www.zhipin.com/wapi/zpgeek/search/joblist.json'
const DETAIL_API = 'https://www.zhipin.com/wapi/zpgeek/job/detail.json'

export function buildJobListApiUrl(input: {
  keyword: string
  cityCode: string
  page: number
  pageSize?: number
  filters?: BossCliFilters
}): string {
  const url = new URL(JOBLIST_API)
  url.searchParams.set('scene', '1')
  url.searchParams.set('query', input.keyword)
  url.searchParams.set('city', input.cityCode)
  url.searchParams.set('page', String(Math.max(1, Math.round(input.page))))
  url.searchParams.set('pageSize', String(Math.max(1, Math.min(100, Math.round(input.pageSize ?? 30)))))
  for (const key of BOSS_FILTER_KEYS) {
    const raw = input.filters?.[key]
    if (!raw) continue
    const code = resolveBossFilter(key, raw)
    if (code) url.searchParams.set(key, code)
  }
  return url.toString()
}

export function buildJobDetailApiUrl(input: { securityId?: string | null; lid?: string | null }): string | null {
  const securityId = (input.securityId ?? '').trim()
  if (!securityId) return null
  const url = new URL(DETAIL_API)
  url.searchParams.set('securityId', securityId)
  const lid = (input.lid ?? '').trim()
  if (lid) url.searchParams.set('lid', lid)
  return url.toString()
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function firstText(...values: unknown[]): string {
  for (const value of values) {
    const cleaned = text(value)
    if (cleaned) return cleaned
  }
  return ''
}

function cleanList(value: unknown, limit = 30): string[] {
  if (!Array.isArray(value)) return []
  const result: string[] = []
  const seen = new Set<string>()
  for (const item of value) {
    const raw = typeof item === 'string'
      ? item
      : item && typeof item === 'object'
        ? firstText((item as Record<string, unknown>).name, (item as Record<string, unknown>).title, (item as Record<string, unknown>).label)
        : ''
    const cleaned = raw.trim().slice(0, 40)
    if (!cleaned || seen.has(cleaned)) continue
    seen.add(cleaned)
    result.push(cleaned)
    if (result.length >= limit) break
  }
  return result
}

function unionLists(...lists: Array<string[] | undefined>): string[] {
  const result: string[] = []
  const seen = new Set<string>()
  for (const list of lists) {
    for (const raw of list ?? []) {
      const value = raw.trim().slice(0, 40)
      if (!value || seen.has(value)) continue
      seen.add(value)
      result.push(value)
      if (result.length >= 30) return result
    }
  }
  return result
}

export function stripHtmlDescription(value: unknown): string {
  const raw = text(value)
  if (!raw) return ''
  if (!/[<>]/.test(raw)) return raw
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function extractJobDetailResponse(payload: unknown): JobDetailApiResult {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { code: null, message: '', detail: null }
  }
  const record = payload as Record<string, unknown>
  const code = typeof record.code === 'number' || typeof record.code === 'string' ? record.code : null
  const message = firstText(record.message, record.msg)
  const zpData = record.zpData && typeof record.zpData === 'object' && !Array.isArray(record.zpData)
    ? record.zpData as Record<string, unknown>
    : null
  if (!zpData) return { code, message, detail: null }
  const jobInfo = zpData.jobInfo && typeof zpData.jobInfo === 'object' && !Array.isArray(zpData.jobInfo)
    ? zpData.jobInfo as Record<string, unknown>
    : zpData
  const brandInfo = zpData.brandComInfo && typeof zpData.brandComInfo === 'object' && !Array.isArray(zpData.brandComInfo)
    ? zpData.brandComInfo as Record<string, unknown>
    : {}
  const bossInfo = zpData.bossInfo && typeof zpData.bossInfo === 'object' && !Array.isArray(zpData.bossInfo)
    ? zpData.bossInfo as Record<string, unknown>
    : jobInfo.bossInfo && typeof jobInfo.bossInfo === 'object' && !Array.isArray(jobInfo.bossInfo)
      ? jobInfo.bossInfo as Record<string, unknown>
      : {}
  const description = stripHtmlDescription(firstText(jobInfo.postDescription, jobInfo.jobDescription, jobInfo.description))
  const city = firstText(jobInfo.locationName, jobInfo.cityName, [jobInfo.cityName, jobInfo.areaDistrict].filter(Boolean).join('·'))
  const detail: BossDetailData = {
    ...(firstText(jobInfo.jobName, jobInfo.jobTitle) ? { title: firstText(jobInfo.jobName, jobInfo.jobTitle) } : {}),
    ...(firstText(brandInfo.brandName, jobInfo.brandName, jobInfo.companyName) ? { company: firstText(brandInfo.brandName, jobInfo.brandName, jobInfo.companyName) } : {}),
    ...(city ? { city } : {}),
    ...(firstText(jobInfo.salaryDesc) ? { salary: firstText(jobInfo.salaryDesc) } : {}),
    ...(firstText(jobInfo.experienceName, jobInfo.jobExperience) ? { experience: firstText(jobInfo.experienceName, jobInfo.jobExperience) } : {}),
    ...(firstText(jobInfo.degreeName, jobInfo.jobDegree) ? { degree: firstText(jobInfo.degreeName, jobInfo.jobDegree) } : {}),
    ...(description ? { description } : {}),
    ...(cleanList(jobInfo.showSkills ?? jobInfo.skills).length ? { skills: cleanList(jobInfo.showSkills ?? jobInfo.skills) } : {}),
    ...(cleanList(jobInfo.welfareList ?? brandInfo.welfareList ?? jobInfo.benefits).length
      ? { benefits: cleanList(jobInfo.welfareList ?? brandInfo.welfareList ?? jobInfo.benefits) }
      : {}),
    ...(firstText(bossInfo.name, jobInfo.bossName) ? { recruiterName: firstText(bossInfo.name, jobInfo.bossName).slice(0, 50) } : {}),
    ...(firstText(bossInfo.title, jobInfo.bossTitle) ? { recruiterTitle: firstText(bossInfo.title, jobInfo.bossTitle).slice(0, 50) } : {}),
    ...(firstText(jobInfo.activeTimeDesc, bossInfo.activeTimeDesc, bossInfo.online === true ? '在线' : '') ? {
      activeLabel: firstText(jobInfo.activeTimeDesc, bossInfo.activeTimeDesc, bossInfo.online === true ? '在线' : '')
    } : {}),
    ...(firstText(jobInfo.jobStatusDesc) ? { statusLabel: firstText(jobInfo.jobStatusDesc) } : {})
  }
  return { code, message, detail }
}

export function activeApiSignal(response: ActiveJsonResponse): PageSignal | null {
  const body = response.body && typeof response.body === 'object' && !Array.isArray(response.body)
    ? response.body as Record<string, unknown>
    : null
  const code = typeof body?.code === 'number' || typeof body?.code === 'string' ? body.code : undefined
  const message = firstText(body?.message, body?.msg)
  const signal = classifyPageState({
    url: response.url,
    status: response.status,
    code,
    text: message
  })
  if (signal.kind === 'risk' || signal.kind === 'login') return signal
  return null
}

function prefer(value: string | undefined, fallback: string | undefined, placeholder: string): string {
  if (value && value !== placeholder) return value
  return fallback || value || placeholder
}

export function enrichCapturedJob(
  base: CapturedJob,
  apiDetail: BossDetailData | null,
  pageDetail: JobDetail | null
): CapturedJob {
  const skills = unionLists(pageDetail?.skills, apiDetail?.skills, base.skills)
  const benefits = unionLists(pageDetail?.benefits, apiDetail?.benefits, base.benefits)
  const pageDescription = pageDetail?.description?.trim()
  const apiDescription = apiDetail?.description?.trim()
  const description = pageDescription && pageDescription.length >= 20
    ? pageDescription
    : apiDescription && apiDescription.length >= 20
      ? apiDescription
      : base.description
  const apiSalary = apiDetail?.salary?.trim()
  const pageSalary = pageDetail?.salary?.trim()
  const salary = apiSalary && apiSalary !== '面议'
    ? apiSalary
    : pageSalary && pageSalary !== '面议'
      ? pageSalary
      : base.salary || pageSalary || apiSalary || '面议'
  const rawParts = [
    base.rawText,
    apiDetail ? [apiDetail.activeLabel, apiDetail.statusLabel, apiDetail.title, apiDetail.company].filter(Boolean).join('；') : '',
    pageDetail
      ? [
          pageDetail.hrActiveLabel ?? '',
          pageDetail.publishStatus === 'new' ? '最新' : pageDetail.publishStatus === 'recruiting' ? '招聘中' : ''
        ].filter(Boolean).join('；')
      : ''
  ].filter(Boolean)
  const baseFreshness = parseFreshnessParts({ statusText: base.rawText, hrText: base.rawText })
  const apiFreshness = parseFreshnessParts({
    statusText: apiDetail?.statusLabel,
    hrText: apiDetail?.activeLabel
  })
  const basePublish = base.publishStatus && base.publishStatus !== 'unknown'
    ? base.publishStatus
    : baseFreshness.publishStatus
  const publishStatus = pageDetail && pageDetail.publishStatus !== 'unknown'
    ? pageDetail.publishStatus
    : apiFreshness.publishStatus !== 'unknown'
      ? apiFreshness.publishStatus
      : basePublish
  const postedAt = pageDetail?.postedAt ?? base.postedAt ?? baseFreshness.postedAt ?? null
  const hrActiveLabel = pageDetail?.hrActiveLabel ??
    apiDetail?.activeLabel ??
    base.hrActiveLabel ??
    baseFreshness.hrActiveLabel ??
    null
  const freshness: FreshnessFields = {
    publishStatus,
    postedAt,
    hrActiveLabel
  }
  const recruiterName = pageDetail?.recruiterName || apiDetail?.recruiterName || base.recruiterName
  const recruiterTitle = pageDetail?.recruiterTitle || apiDetail?.recruiterTitle || base.recruiterTitle
  return {
    ...base,
    ...freshness,
    sourceUrl: base.sourceUrl,
    url: base.url || base.sourceUrl,
    title: prefer(pageDetail?.title || apiDetail?.title, base.title, '未注明职位'),
    company: prefer(pageDetail?.company || apiDetail?.company, base.company, '未注明公司'),
    city: prefer(pageDetail?.city || apiDetail?.city, base.city, '未注明'),
    salary,
    experience: prefer(pageDetail?.experience || apiDetail?.experience, base.experience, '未注明'),
    degree: prefer(pageDetail?.degree || apiDetail?.degree, base.degree, '未注明'),
    description,
    rawText: rawParts.join('；').slice(0, 2000),
    ...(skills.length ? { skills } : {}),
    ...(benefits.length ? { benefits } : {}),
    ...(recruiterName ? { recruiterName: recruiterName.slice(0, 50) } : {}),
    ...(recruiterTitle ? { recruiterTitle: recruiterTitle.slice(0, 50) } : {})
  }
}
