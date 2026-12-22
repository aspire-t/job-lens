import { describe, expect, it } from 'vitest'
import { buildOptions } from '@/lib/options'

describe('dynamic options', () => {
  it('derives cities, companies, sources and skills from user jobs', () => {
    const options = buildOptions([{
      title: '高级前端工程师',
      company: '星环科技',
      city: '上海',
      experience: '3-5年',
      degree: '本科',
      description: '使用 React、TypeScript 与 Python 构建数据平台',
      source: 'manual',
      salaryMin: 25,
      salaryMax: 40
    }])

    expect(options.cities).toContain('上海')
    expect(options.companies).toContain('星环科技')
    expect(options.titles).toContain('高级前端工程师')
    expect(options.sources).toContain('manual')
    expect(options.keywords).toContain('前端')
    expect(options.skills).toContain('React')
    expect(options.salaryRange).toEqual({ min: 25, max: 40 })
    expect(options.fromLibrary).toBe(1)
  })

  it('includes preset options even when library is empty', () => {
    const options = buildOptions([])
    expect(options.cities).toContain('北京')
    expect(options.keywords).toContain('数据')
    expect(options.skills).toContain('Python')
    expect(options.fromLibrary).toBe(0)
  })
})
