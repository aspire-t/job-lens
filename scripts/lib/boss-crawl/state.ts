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
  cooldownUntil?: string | null
  lastRisk?: { code: string; message: string; at: string } | null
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
    cooldownUntil: null,
    lastRisk: null,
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
    parsed.cooldownUntil = parsed.cooldownUntil ?? null
    parsed.lastRisk = parsed.lastRisk ?? null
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

export function markRisk(
  state: CrawlState,
  code: string,
  message: string,
  now: Date = new Date(),
  cooldownMs = 30 * 60 * 1000
) {
  state.cooldownUntil = new Date(now.getTime() + cooldownMs).toISOString()
  state.lastRisk = { code, message, at: now.toISOString() }
}

export function cooldownRemainingMs(state: CrawlState, now: Date = new Date()) {
  if (!state.cooldownUntil) return 0
  const until = Date.parse(state.cooldownUntil)
  if (Number.isNaN(until)) return 0
  return Math.max(0, until - now.getTime())
}

export function resolveCrawlState(input: {
  stateFile: string
  keyword: string
  city: string
  limit: number
  dailyLimit: number
  resume: boolean
  now?: Date
}): { state: CrawlState; cooldownMs: number } {
  const now = input.now ?? new Date()
  const saved = loadState(input.stateFile)
  const sameQuery = saved && saved.keyword === input.keyword && saved.city === input.city
  let state: CrawlState
  if (input.resume && sameQuery) {
    state = saved
  } else if (sameQuery) {
    state = createState(input.keyword, input.city, input.limit, input.dailyLimit)
    state.cooldownUntil = saved.cooldownUntil ?? null
    state.lastRisk = saved.lastRisk ?? null
  } else {
    state = createState(input.keyword, input.city, input.limit, input.dailyLimit)
  }
  return { state, cooldownMs: cooldownRemainingMs(state, now) }
}
