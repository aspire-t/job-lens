import { describe, expect, it } from 'vitest'
import {
  normalizeOptionalText,
  normalizeStringList,
  parseStoredList,
  serializeStoredList
} from '@/lib/job-fields'

describe('岗位可见字段工具', () => {
  it('归一化字符串列表时去掉空值与非字符串、去重、截断并限制数量', () => {
    expect(normalizeStringList([' React ', 'React', '', 123, 'a'.repeat(80)], { maxItems: 2, maxLength: 10 }))
      .toEqual(['React', 'aaaaaaaaaa'])
  })

  it('过滤噪声标签并使用默认长度与数量上限', () => {
    expect(normalizeStringList(['竞争力分析', ' React ', 'BOSS安全提示', 'React'])).toEqual(['React'])
    expect(normalizeStringList(Array.from({ length: 40 }, (_, index) => `技能${index}`))).toHaveLength(30)
    expect(normalizeStringList(['x'.repeat(60)])[0]).toHaveLength(40)
    expect(normalizeStringList('React')).toEqual([])
  })

  it('将未知、占位文案与招聘者噪声归一化为缺失，但不过滤正常值', () => {
    for (const placeholder of ['未知', '未注明', '暂无', '暂无数据', ' 未知 ', '招聘者']) {
      expect(normalizeStringList([placeholder, 'React'])).toEqual(['React'])
      expect(normalizeOptionalText(placeholder)).toBeNull()
    }
    expect(normalizeStringList(['五险一金', '招聘者', '暂无'])).toEqual(['五险一金'])
    expect(normalizeOptionalText('招聘经理')).toBe('招聘经理')
    expect(normalizeOptionalText('王经理')).toBe('王经理')
    expect(normalizeStringList(['数据结构', '数据分析'])).toEqual(['数据结构', '数据分析'])
  })

  it('序列化与解析存储列表', () => {
    expect(serializeStoredList([])).toBeNull()
    expect(serializeStoredList(undefined)).toBeNull()
    const stored = serializeStoredList(['React', 'TypeScript'])
    expect(stored).toBe('["React","TypeScript"]')
    expect(parseStoredList(stored)).toEqual(['React', 'TypeScript'])
    expect(parseStoredList('not-json')).toEqual([])
    expect(parseStoredList('{"React":true}')).toEqual([])
    expect(parseStoredList(null)).toEqual([])
    expect(parseStoredList(undefined)).toEqual([])
  })

  it('归一化可选文本并限制长度', () => {
    expect(normalizeOptionalText('  王  ', 3)).toBe('王')
    expect(normalizeOptionalText('abcdef', 3)).toBe('abc')
    expect(normalizeOptionalText('   ')).toBeNull()
    expect(normalizeOptionalText(null)).toBeNull()
    expect(normalizeOptionalText(123)).toBeNull()
    expect(normalizeOptionalText('x'.repeat(80))).toHaveLength(50)
  })
})
