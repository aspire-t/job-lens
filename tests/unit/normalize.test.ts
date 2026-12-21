import { describe, expect, it } from 'vitest'
import { normalizeCity, parseDegree, parseExperience, parseSalary, salaryLabel } from '@/lib/normalize'
import { normalFingerprint } from '@/lib/dedupe'

describe('normalize', () => {
  it('parses K salary ranges', () => {
    expect(parseSalary('25-40K·14薪')).toEqual({ min: 25, max: 40 })
  })

  it('parses monthly yuan ranges', () => {
    expect(parseSalary('150000-250000元/月')).toEqual({ min: 150, max: 250 })
  })

  it('normalizes city, experience and degree', () => {
    expect(normalizeCity('上海市浦东新区')).toBe('上海')
    expect(parseExperience('3-5年')).toBe('3-5年')
    expect(parseDegree('本科及以上')).toBe('本科')
  })

  it('formats salary label', () => {
    expect(salaryLabel(25, 40)).toBe('25K-40K')
    expect(salaryLabel(null, null)).toBe('薪资面议')
  })

  it('creates stable fingerprint', () => {
    const input = { title: '前端工程师', company: '星环科技', city: '上海', salaryMin: 25, salaryMax: 40 }
    expect(normalFingerprint(input)).toBe(normalFingerprint(input))
  })
})
