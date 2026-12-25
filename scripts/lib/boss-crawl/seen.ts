import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { dirname, join, resolve } from 'path'

export type SeenJobRecord = {
  firstSeenAt: string
  lastSeenAt: string
}

export type SeenLedger = {
  version: 1
  jobs: Record<string, SeenJobRecord>
  updatedAt: string
}

export const SEEN_LEDGER_FILE = 'boss-crawl-seen.json'
const DEFAULT_RETENTION_DAYS = 90

export function seenLedgerPath(stateDir: string): string {
  return join(resolve(stateDir), SEEN_LEDGER_FILE)
}

export function seenJobKey(sourceUrl: string): string {
  try {
    const url = new URL(sourceUrl)
    url.search = ''
    url.hash = ''
    return `${url.origin}${url.pathname.replace(/\/$/, '')}`
  } catch {
    return sourceUrl.split(/[?#]/)[0].replace(/\/$/, '')
  }
}

function emptyLedger(now: Date): SeenLedger {
  return { version: 1, jobs: {}, updatedAt: now.toISOString() }
}

export function loadSeenLedger(path: string, now: Date = new Date()): SeenLedger {
  if (!existsSync(path)) return emptyLedger(now)
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<SeenLedger>
    const jobs: Record<string, SeenJobRecord> = {}
    if (parsed.jobs && typeof parsed.jobs === 'object' && !Array.isArray(parsed.jobs)) {
      for (const [key, value] of Object.entries(parsed.jobs)) {
        if (!value || typeof value !== 'object') continue
        const record = value as Partial<SeenJobRecord>
        if (typeof record.firstSeenAt !== 'string' || typeof record.lastSeenAt !== 'string') continue
        jobs[key] = { firstSeenAt: record.firstSeenAt, lastSeenAt: record.lastSeenAt }
      }
    }
    return {
      version: 1,
      jobs,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : now.toISOString()
    }
  } catch {
    return emptyLedger(now)
  }
}

export function markSeenJobs(ledger: SeenLedger, keys: readonly string[], now: Date = new Date()) {
  const at = now.toISOString()
  for (const raw of keys) {
    if (!raw) continue
    const key = seenJobKey(raw)
    const existing = ledger.jobs[key]
    ledger.jobs[key] = {
      firstSeenAt: existing?.firstSeenAt ?? at,
      lastSeenAt: at
    }
  }
  ledger.updatedAt = at
}

export function hasSeenJob(ledger: SeenLedger, sourceUrl: string): boolean {
  if (!sourceUrl) return false
  return Boolean(ledger.jobs[seenJobKey(sourceUrl)])
}

export function pruneSeenLedger(
  ledger: SeenLedger,
  now: Date = new Date(),
  retentionDays: number = DEFAULT_RETENTION_DAYS
) {
  const cutoff = now.getTime() - retentionDays * 24 * 60 * 60 * 1000
  for (const [key, record] of Object.entries(ledger.jobs)) {
    const timestamp = Date.parse(record.lastSeenAt)
    if (Number.isNaN(timestamp) || timestamp < cutoff) delete ledger.jobs[key]
  }
}

export function saveSeenLedger(path: string, ledger: SeenLedger, now: Date = new Date()) {
  pruneSeenLedger(ledger, now)
  ledger.updatedAt = now.toISOString()
  mkdirSync(dirname(resolve(path)), { recursive: true })
  const tmp = `${path}.tmp`
  writeFileSync(tmp, JSON.stringify(ledger, null, 2), 'utf8')
  renameSync(tmp, path)
}
