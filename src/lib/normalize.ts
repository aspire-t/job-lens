export function normalizeText(value: string) {
  return value.replace(/\s+/g, ' ').trim()
}

export function normalizeCity(value: string) {
  const city = normalizeText(value)
  const matches = ['北京', '上海', '广州', '深圳', '杭州', '成都', '武汉', '南京', '苏州', '重庆'].filter((name) => city.includes(name))
  return matches[0] ?? city.slice(0, 20) ?? '未注明'
}

export function parseSalary(value: string): { min: number | null; max: number | null } {
  const text = normalizeText(value).replace(/,/g, '')
  const kMatch = text.match(/(\d+(?:\.\d+)?)\s*[-~至]\s*(\d+(?:\.\d+)?)\s*[kK]/)
  if (kMatch) return { min: Math.round(Number(kMatch[1])), max: Math.round(Number(kMatch[2])) }
  const yuanMatch = text.match(/(\d{5,7})\s*[-~至]\s*(\d{5,7})/)
  if (yuanMatch) return { min: Math.round(Number(yuanMatch[1]) / 1000), max: Math.round(Number(yuanMatch[2]) / 1000) }
  const single = text.match(/(\d+(?:\.\d+)?)\s*[kK]/)
  if (single) {
    const val = Math.round(Number(single[1]))
    return { min: val, max: val }
  }
  return { min: null, max: null }
}

export function parseExperience(value: string) {
  const text = normalizeText(value)
  if (/不限|经验不限/.test(text)) return '经验不限'
  const match = text.match(/(\d+)[-~至]?(\d+)?年/)
  if (match) return match[2] ? `${match[1]}-${match[2]}年` : `${match[1]}年`
  return text.slice(0, 20) || '未注明'
}

export function parseDegree(value: string) {
  const text = normalizeText(value)
  if (/博士/.test(text)) return '博士'
  if (/硕士|研究生/.test(text)) return '硕士'
  if (/本科/.test(text)) return '本科'
  if (/大专/.test(text)) return '大专'
  return text.slice(0, 20) || '学历不限'
}

export function salaryLabel(min: number | null, max: number | null) {
  if (!min && !max) return '薪资面议'
  if (min && max && min === max) return `${min}K`
  return `${min ?? '?'}K-${max ?? '?'}K`
}
