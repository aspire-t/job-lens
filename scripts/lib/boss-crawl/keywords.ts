export const BOSS_DEFAULT_KEYWORDS = [
  '前端工程师',
  'Web前端',
  'React',
  'Vue',
  'Flutter',
  'React Native',
  '全栈工程师',
  'Node.js',
  '后端工程师',
  'Java',
  'Go',
  'Python'
] as const

export function parseBossKeywords(raw?: string | null): string[] {
  if (!raw) return []
  const result: string[] = []
  const seen = new Set<string>()
  for (const part of raw.split(/[,，、]+/)) {
    const value = part.trim()
    const key = value.toLowerCase()
    if (!value || seen.has(key)) continue
    seen.add(key)
    result.push(value)
  }
  return result
}
