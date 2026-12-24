import { createHash } from 'crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { dirname, join, resolve } from 'path'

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

export type GlobalCrawlState = {
  daily: { date: string; count: number }
  cooldownUntil: string | null
  lastRisk: CrawlState['lastRisk'] | null
  updatedAt: string
}

export const GLOBAL_STATE_FILE = 'boss-crawl-global.json'

function today() {
  return new Date().toISOString().slice(0, 10)
}

export function statePath(root: string, keyword: string, city: string) {
  const hash = createHash('sha256').update(`${keyword}|${city}`).digest('hex').slice(0, 12)
  return join(resolve(root), `boss-crawl-${hash}.json`)
}

export function globalStatePath(root: string) {
  return join(resolve(root), GLOBAL_STATE_FILE)
}

function globalFileFor(stateFile: string) {
  return join(dirname(resolve(stateFile)), GLOBAL_STATE_FILE)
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

export function loadGlobalState(path: string): GlobalCrawlState | null {
  if (!existsSync(path)) return null
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<GlobalCrawlState>
    const count = typeof parsed.daily?.count === 'number' && Number.isFinite(parsed.daily.count)
      ? Math.max(0, Math.trunc(parsed.daily.count))
      : 0
    const date = typeof parsed.daily?.date === 'string' ? parsed.daily.date : today()
    const daily = date === today() ? { date, count } : { date: today(), count: 0 }
    return {
      daily,
      cooldownUntil: typeof parsed.cooldownUntil === 'string' ? parsed.cooldownUntil : null,
      lastRisk: parsed.lastRisk ?? null,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString()
    }
  } catch {
    return null
  }
}

export function saveGlobalState(path: string, state: CrawlState) {
  mkdirSync(dirname(resolve(path)), { recursive: true })
  const daily = state.daily.date === today()
    ? { date: state.daily.date, count: Math.max(0, Math.trunc(state.daily.count)) }
    : { date: today(), count: 0 }
  const globalState: GlobalCrawlState = {
    daily,
    cooldownUntil: state.cooldownUntil ?? null,
    lastRisk: state.lastRisk ?? null,
    updatedAt: new Date().toISOString()
  }
  const tmp = `${path}.tmp`
  writeFileSync(tmp, JSON.stringify(globalState, null, 2), 'utf8')
  renameSync(tmp, path)
}

export function saveState(path: string, state: CrawlState) {
  mkdirSync(dirname(resolve(path)), { recursive: true })
  state.updatedAt = new Date().toISOString()
  const tmp = `${path}.tmp`
  writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8')
  renameSync(tmp, path)
  saveGlobalState(globalFileFor(path), state)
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
  const global = loadGlobalState(globalFileFor(input.stateFile))
  const sameQuery = saved && saved.keyword === input.keyword && saved.city === input.city
  let state: CrawlState
  if (input.resume && sameQuery) {
    state = saved
  } else {
    state = createState(input.keyword, input.city, input.limit, input.dailyLimit)
  }
  const dailySource = global?.daily ?? saved?.daily ?? state.daily
  state.daily = dailySource.date === today()
    ? { date: today(), count: Math.max(0, Math.trunc(dailySource.count)) }
    : { date: today(), count: 0 }
  state.daily.date = today()
  const riskSource = global ?? saved
  state.cooldownUntil = riskSource?.cooldownUntil ?? null
  state.lastRisk = riskSource?.lastRisk ?? null
  return { state, cooldownMs: cooldownRemainingMs(state, now) }
}
