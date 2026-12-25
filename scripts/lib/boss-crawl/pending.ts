import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs'
import { dirname } from 'path'
import { mkdirSync } from 'fs'
import type { BossBatchItem } from './api'

export type PendingCrawl = {
  items: BossBatchItem[]
  keys: string[]
  savedAt: string
}

export function pendingCrawlPath(stateFile: string): string {
  return stateFile.replace(/\.json$/i, '.pending.json')
}

export function loadPendingCrawl(stateFile: string): PendingCrawl | null {
  const path = pendingCrawlPath(stateFile)
  if (!existsSync(path)) return null
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<PendingCrawl>
    if (!Array.isArray(parsed.items) || !Array.isArray(parsed.keys)) return null
    return {
      items: parsed.items as BossBatchItem[],
      keys: parsed.keys.filter((key): key is string => typeof key === 'string'),
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString()
    }
  } catch {
    return null
  }
}

export function savePendingCrawl(stateFile: string, pending: PendingCrawl): void {
  const path = pendingCrawlPath(stateFile)
  mkdirSync(dirname(path), { recursive: true })
  const temp = `${path}.tmp`
  writeFileSync(temp, JSON.stringify(pending), 'utf8')
  renameSync(temp, path)
}

export function clearPendingCrawl(stateFile: string): void {
  rmSync(pendingCrawlPath(stateFile), { force: true })
}
