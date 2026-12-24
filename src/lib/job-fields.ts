const DEFAULT_MAX_ITEMS = 30
const DEFAULT_MAX_LENGTH = 40
const DEFAULT_TEXT_MAX_LENGTH = 50

const NOISE_LABELS = new Set([
  '竞争力分析',
  'BOSS安全提示',
  'BOSS 安全提示',
  '安全提示',
  '求职安全提示',
  '举报',
  '收藏',
  '分享',
  '查看更多',
  '展开',
  '收起',
  '职位描述',
  '招聘者',
  '公司信息',
  '工商信息'
])

// 未知/占位文案对列表项与可选文本都按缺失处理，避免重复导入时覆盖已有已知值。
const PLACEHOLDER_LABELS = new Set([
  '未知',
  '未注明',
  '暂无',
  '暂无数据',
  '暂无信息',
  '未填写'
])

function isNoiseOrPlaceholder(value: string) {
  return NOISE_LABELS.has(value) || PLACEHOLDER_LABELS.has(value)
}

function positiveLimit(value: number | undefined, fallback: number) {
  if (value === undefined || !Number.isFinite(value)) return fallback
  return Math.max(0, Math.trunc(value))
}

function cleanText(value: string) {
  return value.trim().replace(/\s+/g, ' ')
}

export function normalizeStringList(
  values: unknown,
  options?: { maxItems?: number; maxLength?: number }
): string[] {
  if (!Array.isArray(values)) return []
  const maxItems = positiveLimit(options?.maxItems, DEFAULT_MAX_ITEMS)
  const maxLength = positiveLimit(options?.maxLength, DEFAULT_MAX_LENGTH)
  if (maxItems === 0 || maxLength === 0) return []

  const seen = new Set<string>()
  const result: string[] = []
  for (const value of values) {
    if (typeof value !== 'string') continue
    const cleaned = cleanText(value)
    if (!cleaned || isNoiseOrPlaceholder(cleaned)) continue
    const truncated = cleaned.slice(0, maxLength)
    if (!truncated || isNoiseOrPlaceholder(truncated) || seen.has(truncated)) continue
    seen.add(truncated)
    result.push(truncated)
    if (result.length >= maxItems) break
  }
  return result
}

export function serializeStoredList(values: readonly string[] | undefined): string | null {
  if (!values || values.length === 0) return null
  return JSON.stringify(values)
}

export function parseStoredList(value: string | null | undefined): string[] {
  if (typeof value !== 'string' || !value) return []
  try {
    const parsed: unknown = JSON.parse(value)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is string => typeof item === 'string')
  } catch {
    return []
  }
}

export function normalizeOptionalText(value: unknown, maxLength = DEFAULT_TEXT_MAX_LENGTH): string | null {
  if (typeof value !== 'string') return null
  const cleaned = cleanText(value)
  if (!cleaned || isNoiseOrPlaceholder(cleaned)) return null
  const limit = positiveLimit(maxLength, DEFAULT_TEXT_MAX_LENGTH)
  if (limit === 0) return null
  const truncated = cleaned.slice(0, limit)
  if (!truncated || isNoiseOrPlaceholder(truncated)) return null
  return truncated
}
