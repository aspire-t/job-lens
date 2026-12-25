import { BOSS_DEFAULT_KEYWORDS, parseBossKeywords } from './keywords'

export type ScheduleOptions =
  | { kind: 'every'; minutes: number }
  | { kind: 'at'; hour: number; minute: number }

export type SchedulerConfig = {
  schedule: ScheduleOptions
  keywords: string[]
  cycleLimit: number
  dailyLimit: number
  crawlerArgs: string[]
}

export function parseScheduleOptions(argv: string[]): ScheduleOptions {
  const params = new Map<string, string>()
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index]
    if (!item.startsWith('--')) continue
    const equal = item.indexOf('=')
    if (equal > 0) {
      params.set(item.slice(2, equal), item.slice(equal + 1))
      continue
    }
    const key = item.slice(2)
    const next = argv[index + 1]
    if (next && !next.startsWith('--')) {
      params.set(key, next)
      index += 1
    } else {
      params.set(key, 'true')
    }
  }
  const everyRaw = params.get('every')
  const atRaw = params.get('at')
  if (everyRaw && atRaw) throw new Error('--every 与 --at 只能使用一个')
  if (everyRaw) {
    const minutes = Number(everyRaw)
    if (!Number.isFinite(minutes) || minutes < 1) throw new Error('--every 必须是大于等于 1 的分钟数')
    return { kind: 'every', minutes: Math.round(minutes) }
  }
  if (atRaw) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(atRaw.trim())
    if (!match) throw new Error('--at 格式应为 HH:MM，例如 09:30')
    const hour = Number(match[1])
    const minute = Number(match[2])
    if (hour > 23 || minute > 59) throw new Error('--at 时间超出范围')
    return { kind: 'at', hour, minute }
  }
  throw new Error('请提供定时参数：--every <分钟> 或 --at HH:MM')
}

export function nextScheduleDelayMs(now: Date, options: ScheduleOptions): number {
  if (options.kind === 'every') return Math.max(1000, options.minutes * 60_000)
  const next = new Date(now)
  next.setHours(options.hour, options.minute, 0, 0)
  if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1)
  return Math.max(1000, next.getTime() - now.getTime())
}

export const DEFAULT_BOSS_CITY = '上海'
const SCHEDULER_FLAGS = new Set(['every', 'at', 'now', 'keywords', 'keyword', 'limit', 'daily-limit'])

export function parseSchedulerConfig(argv: string[]): SchedulerConfig {
  const params = new Map<string, string>()
  const keywords: string[] = []
  const crawlerArgs: string[] = []
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index]
    if (!item.startsWith('--')) {
      crawlerArgs.push(item)
      continue
    }
    const equal = item.indexOf('=')
    const key = equal > 0 ? item.slice(2, equal) : item.slice(2)
    const inlineValue = equal > 0 ? item.slice(equal + 1) : null
    const next = argv[index + 1]
    const hasNext = next !== undefined && !next.startsWith('--')
    const value = inlineValue ?? (hasNext ? next : 'true')
    if (inlineValue === null && hasNext) index += 1
    params.set(key, value)
    if (key === 'keyword' || key === 'keywords') {
      keywords.push(...parseBossKeywords(value))
      continue
    }
    if (SCHEDULER_FLAGS.has(key)) continue
    crawlerArgs.push(item)
    if (inlineValue === null && hasNext) crawlerArgs.push(value)
  }
  const hasScheduleFlag = params.has('every') || params.has('at')
  if (params.has('every') && params.has('at')) throw new Error('--every 与 --at 只能使用一个')
  const schedule = hasScheduleFlag
    ? parseScheduleOptions(
        params.has('every')
          ? [`--every=${params.get('every')}`]
          : [`--at=${params.get('at')}`]
      )
    : { kind: 'every' as const, minutes: 120 }

  const cycleLimitRaw = params.get('limit')
  const cycleLimit = cycleLimitRaw === undefined ? 200 : Number(cycleLimitRaw)
  if (!Number.isFinite(cycleLimit) || cycleLimit < 1 || cycleLimit > 200) {
    throw new Error('--limit 必须是 1 到 200 的整数（每轮最多采集数量）')
  }
  const dailyRaw = params.get('daily-limit')
  const dailyLimit = dailyRaw === undefined ? 0 : Number(dailyRaw)
  if (!Number.isFinite(dailyLimit) || dailyLimit < 0 || dailyLimit > 300) {
    throw new Error('--daily-limit 必须在 0 到 300 之间（0 表示不限每日数量）')
  }
  if (!params.has('city')) crawlerArgs.push('--city', DEFAULT_BOSS_CITY)
  return {
    schedule,
    keywords: keywords.length ? [...new Set(keywords)] : [...BOSS_DEFAULT_KEYWORDS],
    cycleLimit: Math.round(cycleLimit),
    dailyLimit: Math.round(dailyLimit),
    crawlerArgs
  }
}

export function allocateKeywordLimit(remaining: number, remainingKeywords: number): number {
  if (remaining <= 0 || remainingKeywords <= 0) return 0
  return Math.ceil(remaining / remainingKeywords)
}

export function parseCrawlerEnvelope(output: string): {
  ok: boolean
  collected: number
  errorCode: string | null
} {
  const lines = output.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).reverse()
  for (const line of lines) {
    try {
      const payload = JSON.parse(line) as {
        ok?: boolean
        data?: { collected?: number }
        error?: { code?: string }
      }
      return {
        ok: payload.ok === true,
        collected: typeof payload.data?.collected === 'number' ? payload.data.collected : 0,
        errorCode: typeof payload.error?.code === 'string' ? payload.error.code : null
      }
    } catch {
      continue
    }
  }
  return { ok: false, collected: 0, errorCode: 'NO_RESULT' }
}
