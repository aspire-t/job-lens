import { createHash } from 'crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { join, resolve } from 'path'

export type CrawlState = {
  keyword: string
  city: string
  limit: number
  pageCursor: number
  processedKeys: string[]
  daily: { date: string; count: number }
  failures: Array<{ key: string; reason: string }>
  updatedAt: string
}

function today() {
  return new Date().toISOString().slice(0, 10)
}

export function statePath(root: string, keyword: string, city: string) {
  const hash = createHash('sha256').update(`${keyword}|${city}`).digest('hex').slice(0, 12)
  return join(resolve(root), `boss-crawl-${hash}.json`)
}

export function createState(keyword: string, city: string, limit: number, dailyLimit: number): CrawlState {
  return {
    keyword,
    city,
    limit,
    pageCursor: 1,
    processedKeys: [],
    daily: { date: today(), count: 0 },
    failures: [],
    updatedAt: new Date().toISOString()
  }
}

export function loadState(path: string): CrawlState | null {
  if (!existsSync(path)) return null
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as CrawlState
    if (!Array.isArray(parsed.processedKeys) || !parsed.daily) return null
    if (parsed.daily.date !== today()) {
      parsed.daily = { date: today(), count: 0 }
    }
    return parsed
  } catch {
    return null
  }
}

export function saveState(path: string, state: CrawlState) {
  mkdirSync(resolve(path, '..'), { recursive: true })
  state.updatedAt = new Date().toISOString()
  const tmp = `${path}.tmp`
  writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8')
  renameSync(tmp, path)
}

export function isProcessed(state: CrawlState, key: string) {
  return state.processedKeys.includes(key)
}

export function markProcessed(state: CrawlState, keys: string[], count: number) {
  keys.forEach((key) => {
    if (!state.processedKeys.includes(key)) state.processedKeys.push(key)
  })
  state.daily.count += count
}

export function remainingQuota(state: CrawlState, dailyLimit: number) {
  return Math.max(0, dailyLimit - state.daily.count)
}
