const PUA_PATTERN = /[\uE000-\uF8FF]/
const MASK_SIZE = 24
const MATCH_THRESHOLD = 0.58
const MATCH_MARGIN = 0.04

export function hasPuaGlyphs(text: string): boolean {
  return PUA_PATTERN.test(text)
}

export function decodePuaText(text: string, mapping: Record<string, string>): string | null {
  if (!text) return text
  if (!hasPuaGlyphs(text)) return text
  let output = ''
  for (const char of Array.from(text)) {
    const code = char.codePointAt(0) ?? 0
    if (code >= 0xe000 && code <= 0xf8ff) {
      const digit = mapping[char]
      if (digit === undefined) return null
      output += digit
    } else {
      output += char
    }
  }
  return output
}

export function maskSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0
  let intersection = 0
  let union = 0
  for (let i = 0; i < a.length; i += 1) {
    const av = a[i] > 0.25 ? 1 : 0
    const bv = b[i] > 0.25 ? 1 : 0
    if (av && bv) intersection += 1
    if (av || bv) union += 1
  }
  return union === 0 ? 0 : intersection / union
}

export function matchPuaMasks(
  puaMasks: Record<string, readonly number[]>,
  digitMasks: Record<string, readonly number[]>,
  threshold = MATCH_THRESHOLD,
  margin = MATCH_MARGIN
): Record<string, string> | null {
  const result: Record<string, string> = {}
  const usedDigits = new Set<string>()
  const entries = Object.entries(puaMasks)
  if (entries.length === 0) return result
  for (const [char, mask] of entries) {
    const scored = Object.entries(digitMasks)
      .map(([digit, digitMask]) => ({ digit, score: maskSimilarity(mask, digitMask) }))
      .sort((left, right) => right.score - left.score)
    const best = scored[0]
    const second = scored[1]
    if (!best || best.score < threshold) return null
    if (second && best.score - second.score < margin) return null
    if (usedDigits.has(best.digit)) return null
    usedDigits.add(best.digit)
    result[char] = best.digit
  }
  return result
}

function quoteFamily(family: string): string {
  const cleaned = family.replace(/["']/g, '').trim()
  if (!cleaned) return 'sans-serif'
  if (/^(sans-serif|serif|monospace|cursive|fantasy|system-ui)$/i.test(cleaned)) return cleaned
  return `"${cleaned.replace(/"/g, '\\"')}"`
}

// 在真实页面上下文执行：用同一字体渲染 PUA 字形与 0-9，按归一化位图匹配；不确定则返回 null。
export async function decodePuaInPage(input: { text: string; fontFamily?: string | null }): Promise<string | null> {
  const text = typeof input?.text === 'string' ? input.text : ''
  const puaPattern = /[\uE000-\uF8FF]/
  if (!puaPattern.test(text)) return text
  const doc = typeof document !== 'undefined' ? document : null
  if (!doc || typeof doc.createElement !== 'function') return null
  const puaChars = Array.from(new Set(Array.from(text).filter((char) => {
    const code = char.codePointAt(0) ?? 0
    return code >= 0xe000 && code <= 0xf8ff
  })))
  if (puaChars.length === 0) return text

  const families: string[] = []
  const addFamily = (raw: string | null | undefined, firstOnly = false) => {
    const value = (raw ?? '').trim()
    if (!value) return
    const parts = firstOnly ? [value.split(',')[0]] : value.split(',')
    for (const part of parts) {
      const family = part.replace(/["']/g, '').trim()
      if (!family || /^(sans-serif|serif|monospace|inherit|initial|unset|system-ui)$/i.test(family)) continue
      if (!families.includes(family)) families.push(family)
    }
  }
  addFamily(input?.fontFamily, true)
  try {
    const walker = doc.createTreeWalker(doc.body || doc.documentElement, 4)
    let node = walker.nextNode()
    let checked = 0
    while (node && checked < 50) {
      const value = node.nodeValue || ''
      if (puaPattern.test(value) && node.parentElement) {
        addFamily(window.getComputedStyle(node.parentElement).fontFamily, true)
        checked += 1
      }
      node = walker.nextNode()
    }
  } catch {
    // 继续尝试 @font-face
  }
  try {
    for (const sheet of Array.from(doc.styleSheets)) {
      let rules: CSSRuleList | null = null
      try {
        rules = sheet.cssRules
      } catch {
        continue
      }
      for (const rule of Array.from(rules || [])) {
        if (rule.type !== 5) continue
        const style = (rule as CSSFontFaceRule).style
        const range = style.getPropertyValue('unicode-range')
        if (range && !/E000|F[0-8][0-9A-F]{2}|U\+E0/i.test(range) && !/U\+0-9|U\+3/i.test(range)) continue
        addFamily(style.getPropertyValue('font-family'), true)
      }
    }
  } catch {
    // 忽略样式表读取异常
  }
  if (families.length === 0) return null

  try {
    if (doc.fonts && doc.fonts.ready) await doc.fonts.ready.catch(() => {})
  } catch {
    // 忽略字体加载等待失败
  }

  const size = 96
  const canvas = doc.createElement('canvas')
  canvas.width = size
  canvas.height = size
  let ctx: CanvasRenderingContext2D | null = null
  try {
    ctx = canvas.getContext('2d', { willReadFrequently: true })
  } catch {
    ctx = null
  }
  if (!ctx) return null

  const maskSize = 24
  const renderMask = (char: string, family: string): number[] | null => {
    ctx.clearRect(0, 0, size, size)
    ctx.font = `64px ${quoteFamily(family)}`
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = '#000'
    const metrics = ctx.measureText(char)
    if (!Number.isFinite(metrics.width) || metrics.width <= 0) return null
    const left = Math.max(0, Math.ceil(metrics.actualBoundingBoxLeft || 0))
    const right = Math.max(0, Math.ceil(metrics.actualBoundingBoxRight || metrics.width))
    const ascent = Math.max(0, Math.ceil(metrics.actualBoundingBoxAscent || 64))
    const descent = Math.max(0, Math.ceil(metrics.actualBoundingBoxDescent || 0))
    const drawX = Math.min(size - 1, Math.max(8, left + 4))
    const baseline = Math.min(size - 2, Math.max(ascent + 4, size - descent - 4))
    ctx.fillText(char, drawX, baseline)
    const image = ctx.getImageData(0, 0, size, size).data
    let minX = size
    let minY = size
    let maxX = -1
    let maxY = -1
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        if (image[(y * size + x) * 4 + 3] > 32) {
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        }
      }
    }
    if (maxX < minX || maxY < minY) return null
    const width = maxX - minX + 1
    const height = maxY - minY + 1
    if (width < 3 || height < 3) return null
    const mask: number[] = []
    for (let gy = 0; gy < maskSize; gy += 1) {
      for (let gx = 0; gx < maskSize; gx += 1) {
        const x0 = minX + Math.floor((gx * width) / maskSize)
        const x1 = Math.max(x0 + 1, minX + Math.floor(((gx + 1) * width) / maskSize))
        const y0 = minY + Math.floor((gy * height) / maskSize)
        const y1 = Math.max(y0 + 1, minY + Math.floor(((gy + 1) * height) / maskSize))
        let total = 0
        let count = 0
        for (let y = y0; y < Math.min(size, y1); y += 1) {
          for (let x = x0; x < Math.min(size, x1); x += 1) {
            total += image[(y * size + x) * 4 + 3] > 32 ? 1 : 0
            count += 1
          }
        }
        mask.push(count > 0 ? total / count : 0)
      }
    }
    const sum = mask.reduce((acc, value) => acc + value, 0)
    return sum > 0 ? mask : null
  }

  const similarity = (a: number[], b: number[]): number => {
    let intersection = 0
    let union = 0
    for (let i = 0; i < a.length; i += 1) {
      const av = a[i] > 0.25 ? 1 : 0
      const bv = b[i] > 0.25 ? 1 : 0
      if (av && bv) intersection += 1
      if (av || bv) union += 1
    }
    return union === 0 ? 0 : intersection / union
  }

  let bestMapping: Record<string, string> | null = null
  let bestFamilyScore = -1
  for (const family of families.slice(0, 8)) {
    const digitMasks: Record<string, number[]> = {}
    let digitsOk = true
    for (let digit = 0; digit <= 9; digit += 1) {
      const mask = renderMask(String(digit), family)
      if (!mask) {
        digitsOk = false
        break
      }
      digitMasks[String(digit)] = mask
    }
    if (!digitsOk) continue
    const puaMasks: Record<string, number[]> = {}
    for (const char of puaChars) {
      const mask = renderMask(char, family)
      if (!mask) {
        digitsOk = false
        break
      }
      puaMasks[char] = mask
    }
    if (!digitsOk) continue
    const mapping: Record<string, string> = {}
    const usedDigits = new Set<string>()
    let totalScore = 0
    let valid = true
    for (const char of puaChars) {
      const scored = Array.from({ length: 10 }, (_, digit) => ({
        digit: String(digit),
        score: similarity(puaMasks[char], digitMasks[String(digit)])
      })).sort((left, right) => right.score - left.score)
      const best = scored[0]
      const second = scored[1]
      if (!best || best.score < 0.58 || (second && best.score - second.score < 0.04) || usedDigits.has(best.digit)) {
        valid = false
        break
      }
      usedDigits.add(best.digit)
      mapping[char] = best.digit
      totalScore += best.score
    }
    if (!valid) continue
    const average = totalScore / puaChars.length
    if (average > bestFamilyScore) {
      bestFamilyScore = average
      bestMapping = mapping
    }
  }
  if (!bestMapping) return null
  let output = ''
  for (const char of Array.from(text)) {
    const code = char.codePointAt(0) ?? 0
    if (code >= 0xe000 && code <= 0xf8ff) {
      const digit = bestMapping[char]
      if (digit === undefined) return null
      output += digit
    } else {
      output += char
    }
  }
  return output
}
