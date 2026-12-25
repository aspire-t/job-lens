import type { VbcliRawJob } from './bridge'
import { parseFreshnessParts, type FreshnessFields } from '../../../src/lib/freshness'

export type CapturedJob = VbcliRawJob & Partial<FreshnessFields> & {
  securityId?: string
  lid?: string
  salaryRaw?: string
  skills?: string[]
  benefits?: string[]
  recruiterName?: string | null
  recruiterTitle?: string | null
}

export type BossJobListResponse = {
  jobs: CapturedJob[]
  hasMore: boolean | null
  code: number | string | null
  message: string
}

export function isJobListResponseUrl(raw: string): boolean {
  try {
    const url = new URL(raw)
    return /(^|\.)zhipin\.com$/i.test(url.hostname) &&
      url.pathname.toLowerCase().endsWith('/wapi/zpgeek/search/joblist.json')
  } catch {
    return false
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function cleanList(value: unknown, limit = 30): string[] {
  if (!Array.isArray(value)) return []
  const result: string[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (typeof item !== 'string') continue
    const cleaned = item.trim().slice(0, 40)
    if (!cleaned || seen.has(cleaned)) continue
    seen.add(cleaned)
    result.push(cleaned)
    if (result.length >= limit) break
  }
  return result
}

export function mapJobListJob(raw: unknown): CapturedJob | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  const encryptJobId = text(record.encryptJobId)
  if (!encryptJobId) return null
  const title = text(record.jobName) || '未注明职位'
  const sourceUrl = `https://www.zhipin.com/job_detail/${encryptJobId}.html`
  const city = text(record.cityName) || '未注明'
  const area = text(record.areaDistrict)
  const business = text(record.businessDistrict)
  const company = text(record.brandName) || text(record.companyName) || '未注明公司'
  const salary = text(record.salaryDesc) || '面议'
  const experience = text(record.jobExperience) || text(record.experienceName) || '未注明'
  const degree = text(record.jobDegree) || text(record.degreeName) || '未注明'
  const skills = cleanList(record.skills)
  const benefits = cleanList(record.welfareList)
  const jobLabels = cleanList(record.jobLabels)
  const activeLabel = text(record.activeTimeDesc) || (record.bossOnline === true ? '在线' : '')
  const statusLabel = text(record.jobStatusDesc)
  const freshness = parseFreshnessParts({ statusText: statusLabel, hrText: activeLabel })
  const locationText = [city, area, business].filter(Boolean).join('·')
  const rawText = [
    title,
    company,
    locationText,
    salary,
    experience,
    degree,
    activeLabel,
    statusLabel,
    ...jobLabels,
    ...skills,
    ...benefits
  ].filter(Boolean).join('；').slice(0, 2000)
  const recruiterName = text(record.bossName).slice(0, 50)
  const recruiterTitle = text(record.bossTitle).slice(0, 50)
  const securityId = text(record.securityId) || text(record.encryptSecurityId)
  const lid = text(record.lid)

  return {
    sourceUrl,
    url: sourceUrl,
    title,
    company,
    city,
    salary,
    experience,
    degree,
    description: `来自 BOSS 搜索列表响应：${rawText}`.slice(0, 1000),
    rawText,
    ...freshness,
    ...(securityId ? { securityId } : {}),
    ...(lid ? { lid } : {}),
    ...(skills.length ? { skills } : {}),
    ...(benefits.length ? { benefits } : {}),
    ...(recruiterName ? { recruiterName } : {}),
    ...(recruiterTitle ? { recruiterTitle } : {})
  }
}

export function extractJobListResponse(payload: unknown): BossJobListResponse {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { jobs: [], hasMore: null, code: null, message: '' }
  }
  const record = payload as Record<string, unknown>
  const code = typeof record.code === 'number' || typeof record.code === 'string' ? record.code : null
  const message = typeof record.message === 'string' ? record.message : ''
  const zpData = record.zpData && typeof record.zpData === 'object' && !Array.isArray(record.zpData)
    ? record.zpData as Record<string, unknown>
    : null
  const rawList = zpData && Array.isArray(zpData.jobList) ? zpData.jobList : []
  const jobs = rawList
    .map(mapJobListJob)
    .filter((job): job is CapturedJob => job !== null)
  const hasMore = zpData && typeof zpData.hasMore === 'boolean' ? zpData.hasMore : null
  return { jobs, hasMore, code, message }
}

function cleanJobKey(raw: string): string {
  try {
    const url = new URL(raw)
    return `${url.origin}${url.pathname.replace(/\/$/, '')}`
  } catch {
    return raw.split(/[?#]/)[0].replace(/\/$/, '')
  }
}

function preferText(apiValue: string, domValue: string, placeholder: string): string {
  if (apiValue && apiValue !== placeholder) return apiValue
  return domValue || apiValue
}

function mergeOne(dom: VbcliRawJob, api: CapturedJob): CapturedJob {
  const domExtras = dom as CapturedJob
  const skills = api.skills?.length ? api.skills : domExtras.skills
  const benefits = api.benefits?.length ? api.benefits : domExtras.benefits
  const recruiterName = api.recruiterName || domExtras.recruiterName
  const recruiterTitle = api.recruiterTitle || domExtras.recruiterTitle
  const salary = api.salary && api.salary !== '面议' ? api.salary : (dom.salary || api.salary)
  const rawText = [api.rawText, dom.rawText].filter(Boolean).join('；').slice(0, 2000)
  const publishStatus = domExtras.publishStatus && domExtras.publishStatus !== 'unknown'
    ? domExtras.publishStatus
    : api.publishStatus
  const postedAt = domExtras.postedAt ?? api.postedAt
  const hrActiveLabel = domExtras.hrActiveLabel ?? api.hrActiveLabel
  return {
    ...dom,
    sourceUrl: dom.sourceUrl || api.sourceUrl,
    url: dom.url || api.url,
    title: preferText(api.title, dom.title, '未注明职位'),
    company: preferText(api.company, dom.company, '未注明公司'),
    city: preferText(api.city, dom.city, '未注明'),
    salary,
    experience: preferText(api.experience, dom.experience, '未注明'),
    degree: preferText(api.degree, dom.degree, '未注明'),
    description: dom.description || api.description,
    rawText,
    ...(publishStatus ? { publishStatus } : {}),
    ...(postedAt !== undefined ? { postedAt } : {}),
    ...(hrActiveLabel !== undefined ? { hrActiveLabel } : {}),
    ...(api.securityId || domExtras.securityId ? { securityId: api.securityId || domExtras.securityId } : {}),
    ...(api.lid || domExtras.lid ? { lid: api.lid || domExtras.lid } : {}),
    ...(api.salaryRaw || domExtras.salaryRaw ? { salaryRaw: api.salaryRaw || domExtras.salaryRaw } : {}),
    ...(skills ? { skills } : {}),
    ...(benefits ? { benefits } : {}),
    ...(recruiterName ? { recruiterName } : {}),
    ...(recruiterTitle ? { recruiterTitle } : {})
  }
}

export function mergeCapturedJobs(domJobs: VbcliRawJob[], apiJobs: CapturedJob[]): CapturedJob[] {
  const apiByKey = new Map<string, CapturedJob>()
  for (const job of apiJobs) {
    if (job.sourceUrl) apiByKey.set(cleanJobKey(job.sourceUrl), job)
  }
  const seen = new Set<string>()
  const merged: CapturedJob[] = []
  for (const dom of domJobs) {
    const key = cleanJobKey(dom.sourceUrl)
    seen.add(key)
    const api = apiByKey.get(key)
    merged.push(api ? mergeOne(dom, api) : dom)
  }
  for (const job of apiJobs) {
    const key = cleanJobKey(job.sourceUrl)
    if (!job.sourceUrl || seen.has(key)) continue
    seen.add(key)
    merged.push(job)
  }
  return merged
}
