import { createHash } from 'crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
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
const MAX_DAILY_QUOTA = 300
const LEGACY_STATE_FILE = /^boss-crawl-[0-9a-f]{12}\.json$/i

function dateKey(now: Date = new Date()) {
  return now.toISOString().slice(0, 10)
}

function today() {
  return dateKey()
}

function normalizeCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(MAX_DAILY_QUOTA, Math.max(0, Math.trunc(value)))
    : 0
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

export function loadState(path: string, now: Date = new Date()): CrawlState | null {
  if (!existsSync(path)) return null
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as CrawlState
    if (!Array.isArray(parsed.processedKeys) || !parsed.daily) return null
    const date = dateKey(now)
    if (parsed.daily.date !== date) {
      parsed.daily = { date, count: 0 }
    } else {
      parsed.daily = { date, count: normalizeCount(parsed.daily.count) }
    }
    parsed.cooldownUntil = parsed.cooldownUntil ?? null
    parsed.lastRisk = parsed.lastRisk ?? null
    return parsed
  } catch {
    return null
  }
}

export function loadGlobalState(path: string, now: Date = new Date()): GlobalCrawlState | null {
  if (!existsSync(path)) return null
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<GlobalCrawlState>
    const date = dateKey(now)
    const count = normalizeCount(parsed.daily?.count)
    const savedDate = typeof parsed.daily?.date === 'string' ? parsed.daily.date : date
    const daily = savedDate === date ? { date, count } : { date, count: 0 }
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

export function saveGlobalState(path: string, state: CrawlState, now: Date = new Date()) {
  mkdirSync(dirname(resolve(path)), { recursive: true })
  const date = dateKey(now)
  const daily = state.daily.date === date
    ? { date, count: normalizeCount(state.daily.count) }
    : { date, count: 0 }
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

export function saveState(path: string, state: CrawlState, now: Date = new Date()) {
  state.updatedAt = now.toISOString()
  saveGlobalState(globalFileFor(path), state, now)
  mkdirSync(dirname(resolve(path)), { recursive: true })
  const tmp = `${path}.tmp`
  writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8')
  renameSync(tmp, path)
}

export function isProcessed(state: CrawlState, key: string) {
  return state.processedKeys.includes(key)
}

export function markProcessed(state: CrawlState, keys: string[]) {
  keys.forEach((key) => {
    if (!state.processedKeys.includes(key)) state.processedKeys.push(key)
  })
}

export function chargeDailyUsage(state: CrawlState, count: number, now: Date = new Date()) {
  const delta = Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : 0
  if (delta <= 0) return
  const date = dateKey(now)
  const current = state.daily.date === date ? normalizeCount(state.daily.count) : 0
  state.daily = { date, count: Math.min(MAX_DAILY_QUOTA, current + delta) }
}

export function remainingQuota(state: CrawlState, dailyLimit: number) {
  if (!Number.isFinite(dailyLimit) && dailyLimit !== Number.POSITIVE_INFINITY) return 0
  if (dailyLimit <= 0) return Number.POSITIVE_INFINITY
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

function legacyStateFiles(stateDir: string, extraStateFile?: string): string[] {
  const files = new Set<string>()
  const globalPath = resolve(join(stateDir, GLOBAL_STATE_FILE))
  try {
    for (const name of readdirSync(stateDir)) {
      if (!LEGACY_STATE_FILE.test(name)) continue
      const full = resolve(join(stateDir, name))
      if (full !== globalPath) files.add(full)
    }
  } catch {
    // state directory may not exist yet
  }
  if (extraStateFile) {
    const full = resolve(extraStateFile)
    if (full !== globalPath && existsSync(full)) files.add(full)
  }
  return [...files]
}

function isLegacyCrawlState(value: unknown): value is CrawlState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  if (typeof record.keyword !== 'string' || typeof record.city !== 'string') return false
  if (!Array.isArray(record.processedKeys) || !Array.isArray(record.failures)) return false
  if (typeof record.updatedAt !== 'string') return false
  const daily = record.daily
  if (!daily || typeof daily !== 'object' || Array.isArray(daily)) return false
  const dailyRecord = daily as Record<string, unknown>
  if (typeof dailyRecord.date !== 'string') return false
  if (typeof dailyRecord.count !== 'number' || !Number.isFinite(dailyRecord.count)) return false
  return true
}

function aggregateLegacyStates(input: {
  stateDir: string
  extraStateFile?: string
  now: Date
}): GlobalCrawlState | null {
  const date = dateKey(input.now)
  let found = false
  let count = 0
  let cooldownUntil: string | null = null
  let cooldownMs = Number.NEGATIVE_INFINITY
  let lastRisk: CrawlState['lastRisk'] = null
  let lastRiskMs = Number.NEGATIVE_INFINITY
  for (const file of legacyStateFiles(input.stateDir, input.extraStateFile)) {
    let legacy: CrawlState
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8')) as unknown
      if (!isLegacyCrawlState(parsed)) continue
      legacy = parsed
    } catch {
      continue
    }
    found = true
    if (legacy.daily && typeof legacy.daily === 'object') {
      const dailyDate = typeof legacy.daily.date === 'string' ? legacy.daily.date : ''
      if (dailyDate === date) count += normalizeCount(legacy.daily.count)
    }
    if (typeof legacy.cooldownUntil === 'string' && legacy.cooldownUntil) {
      const ms = Date.parse(legacy.cooldownUntil)
      if (!Number.isNaN(ms) && ms > cooldownMs) {
        cooldownMs = ms
        cooldownUntil = legacy.cooldownUntil
      }
    }
    if (legacy.lastRisk && typeof legacy.lastRisk === 'object' && typeof legacy.lastRisk.at === 'string') {
      const risk = legacy.lastRisk
      const ms = Date.parse(risk.at)
      if (!Number.isNaN(ms)) {
        if (ms > lastRiskMs) {
          lastRiskMs = ms
          lastRisk = risk
        }
      } else if (!lastRisk) {
        lastRisk = risk
      }
    }
  }
  if (!found) return null
  return {
    daily: { date, count: Math.min(MAX_DAILY_QUOTA, count) },
    cooldownUntil,
    lastRisk,
    updatedAt: new Date().toISOString()
  }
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
  const date = dateKey(now)
  const saved = loadState(input.stateFile, now)
  const global = loadGlobalState(globalFileFor(input.stateFile), now)
  const legacy = global
    ? null
    : aggregateLegacyStates({
        stateDir: dirname(resolve(input.stateFile)),
        extraStateFile: input.stateFile,
        now
      })
  const sameQuery = saved && saved.keyword === input.keyword && saved.city === input.city
  let state: CrawlState
  if (input.resume && sameQuery) {
    state = saved
  } else {
    state = createState(input.keyword, input.city, input.limit, input.dailyLimit)
  }
  const dailySource = global?.daily ?? legacy?.daily ?? saved?.daily ?? state.daily
  state.daily = dailySource.date === date
    ? { date, count: normalizeCount(dailySource.count) }
    : { date, count: 0 }
  const riskSource = global ?? legacy ?? saved
  state.cooldownUntil = riskSource?.cooldownUntil ?? null
  state.lastRisk = riskSource?.lastRisk ?? null
  return { state, cooldownMs: cooldownRemainingMs(state, now) }
}
