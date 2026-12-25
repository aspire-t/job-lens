import { describe, expect, it } from 'vitest'
import { parseGreetingSource, serializeGreetingDraft } from '@/lib/greeting/draft'
import { serializeGreetingProfile } from '@/lib/greeting/profile'

describe('greeting serializers', () => {
  it('returns an empty profile when no record exists', () => {
    expect(serializeGreetingProfile(null)).toEqual({
      targetRole: '',
      years: '',
      highlights: '',
      projects: ''
    })
  })

  it('serializes profile fields with defaults for missing values', () => {
    expect(serializeGreetingProfile({
      targetRole: '前端工程师',
      years: '5 年',
      highlights: '',
      projects: '数据看板'
    })).toEqual({
      targetRole: '前端工程师',
      years: '5 年',
      highlights: '',
      projects: '数据看板'
    })
  })

  it('serializes greeting drafts and normalizes sources', () => {
    const updatedAt = new Date('2026-12-25T10:00:00.000Z')
    const draft = serializeGreetingDraft({
      id: 'draft-1',
      content: '您好，看到岗位很感兴趣。',
      source: 'llm',
      model: 'gpt-4o-mini',
      updatedAt
    })

    expect(draft).toEqual({
      id: 'draft-1',
      content: '您好，看到岗位很感兴趣。',
      source: 'llm',
      model: 'gpt-4o-mini',
      updatedAt: '2026-12-25T10:00:00.000Z'
    })
    expect(parseGreetingSource('manual')).toBe('manual')
    expect(parseGreetingSource('unexpected')).toBe('template')
  })
})
