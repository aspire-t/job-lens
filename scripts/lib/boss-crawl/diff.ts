// 跨轮新增标记：与基准结果（同关键词/同城市/同公司过滤的最近一份，或 --diff-base 指定文件）
// 对比 sourceUrl，标记本轮新增岗位 is_new。纯函数便于单测。

import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'fs'
import { createHash } from 'crypto'
import { dirname, join, resolve } from 'path'

export type DiffBaseline = {
  keys: Set<string>
  source: string | null
}

export type DiffMarker = {
  isNew: boolean
}

export type DiffSummary = {
  baselineSource: string | null
  baselineCount: number
  newCount: number
  existingCount: number
}

function normalizeSourceUrl(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.split('?')[0].trim()
}

function extractSourceUrls(value: unknown): string[] {
  const keys: string[] = []
  const seen = new Set<string>()
  const add = (raw: unknown) => {
    const key = normalizeSourceUrl(raw)
    if (!key || seen.has(key)) return
    seen.add(key)
    keys.push(key)
  }
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) {
      for (const item of node) walk(item)
      return
    }
    const record = node as Record<string, unknown>
    if (typeof record.sourceUrl === 'string') add(record.sourceUrl)
    if (typeof record.url === 'string' && record.url.includes('/job_detail/')) add(record.url)
    for (const key of ['jobs', 'items', 'results', 'data']) {
      if (record[key] !== undefined) walk(record[key])
    }
  }
  walk(value)
  return keys
}

export function readDiffBaselineFromFile(path: string): DiffBaseline {
  const full = resolve(path)
  if (!existsSync(full)) {
    throw new Error(`DIFF_BASE_NOT_FOUND:${path}`)
  }
  const parsed = JSON.parse(readFileSync(full, 'utf8')) as unknown
  const keys = extractSourceUrls(parsed)
  return { keys: new Set(keys), source: full }
}

export function emptyBaseline(): DiffBaseline {
  return { keys: new Set<string>(), source: null }
}

export function markNewJobs<T extends { sourceUrl: string }>(
  jobs: readonly T[],
  baseline: DiffBaseline
): { jobs: Array<T & DiffMarker>; summary: DiffSummary } {
  let newCount = 0
  const marked = jobs.map((job) => {
    const key = normalizeSourceUrl(job.sourceUrl)
    const isNew = !baseline.keys.has(key)
    if (isNew) newCount += 1
    return { ...job, isNew }
  })
  return {
    jobs: marked,
    summary: {
      baselineSource: baseline.source,
      baselineCount: baseline.keys.size,
      newCount,
      existingCount: jobs.length - newCount
    }
  }
}

export type DiffSnapshot = ReturnType<typeof buildDiffSnapshot>

export function buildDiffSnapshot(input: {
  keyword: string
  city: string
  company: string
  filters: Record<string, unknown>
  jobs: Array<{ sourceUrl: string; isNew?: boolean }>
  createdAt?: string
}) {
  return {
    schema_version: '1.0',
    keyword: input.keyword,
    city: input.city,
    company: input.company,
    filters: input.filters,
    createdAt: input.createdAt ?? new Date().toISOString(),
    jobs: input.jobs.map((job) => ({
      sourceUrl: normalizeSourceUrl(job.sourceUrl),
      ...(job.isNew !== undefined ? { isNew: job.isNew } : {})
    }))
  }
}

const SNAPSHOT_PREFIX = 'boss-diff-snapshot-'

function snapshotQueryHash(keyword: string, city: string, company: string, filters: Record<string, unknown>) {
  return createHash('sha256')
    .update(JSON.stringify({ keyword, city, company, filters }))
    .digest('hex')
    .slice(0, 12)
}

function snapshotPath(
  stateDir: string,
  keyword: string,
  city: string,
  company: string,
  filters: Record<string, unknown>,
  day: string
) {
  return join(resolve(stateDir), `${SNAPSHOT_PREFIX}${snapshotQueryHash(keyword, city, company, filters)}-${day}.json`)
}

function isSnapshot(value: unknown): value is DiffSnapshot {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return (
    typeof record.keyword === 'string' &&
    typeof record.city === 'string' &&
    typeof record.company === 'string' &&
    Array.isArray(record.jobs)
  )
}

function dateKey(now: Date) {
  return now.toISOString().slice(0, 10)
}

// 自动读取同关键词/城市/公司/筛选、日期早于本轮的最近一份快照作为对比基准。
// 同一天多轮抓取覆盖同一份当天快照（折叠为一轮），因此只与历史日期比较。
export function findDiffBaseline(input: {
  stateDir: string
  keyword: string
  city: string
  company: string
  filters: Record<string, unknown>
  now?: Date
}): DiffBaseline {
  const now = input.now ?? new Date()
  const today = dateKey(now)
  const dir = resolve(input.stateDir)
  const hash = snapshotQueryHash(input.keyword, input.city, input.company, input.filters)
  let latestDay = ''
  let latestPath = ''
  try {
    for (const name of readdirSync(dir)) {
      const match = name.match(new RegExp(`^${SNAPSHOT_PREFIX}${hash}-(\\d{4}-\\d{2}-\\d{2})\\.json$`))
      if (!match) continue
      const day = match[1]
      if (day >= today) continue
      if (day > latestDay) {
        latestDay = day
        latestPath = join(dir, name)
      }
    }
  } catch {
    return emptyBaseline()
  }
  if (!latestPath) return emptyBaseline()
  try {
    const parsed = JSON.parse(readFileSync(latestPath, 'utf8')) as unknown
    if (!isSnapshot(parsed)) return emptyBaseline()
    return { keys: new Set(extractSourceUrls(parsed.jobs)), source: latestPath }
  } catch {
    return emptyBaseline()
  }
}

export function saveDiffSnapshot(input: {
  stateDir: string
  keyword: string
  city: string
  company: string
  filters: Record<string, unknown>
  snapshot: DiffSnapshot
  now?: Date
}) {
  const day = dateKey(input.now ?? new Date())
  const path = snapshotPath(input.stateDir, input.keyword, input.city, input.company, input.filters, day)
  mkdirSync(dirname(path), { recursive: true })
  const tmp = `${path}.tmp`
  writeFileSync(tmp, JSON.stringify(input.snapshot, null, 2), 'utf8')
  renameSync(tmp, path)
  return path
}
