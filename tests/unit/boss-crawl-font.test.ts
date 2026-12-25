import { describe, expect, it } from 'vitest'
import {
  decodePuaInPage,
  decodePuaText,
  hasPuaGlyphs,
  maskSimilarity,
  matchPuaMasks
} from '../../scripts/lib/boss-crawl/font'

function digitMasks(): Record<string, number[]> {
  const masks: Record<string, number[]> = {}
  for (let digit = 0; digit <= 9; digit += 1) {
    const mask = Array.from({ length: 100 }, () => 0)
    mask[digit * 10] = 1
    mask[digit * 10 + 1] = 1
    masks[String(digit)] = mask
  }
  return masks
}

describe('BOSS PUA 字体薪资解密', () => {
  it('识别 PUA 并在映射完整时解码，缺失映射时安全失败', () => {
    expect(hasPuaGlyphs('20-40K')).toBe(false)
    expect(hasPuaGlyphs('\uE031\uE032K')).toBe(true)
    expect(decodePuaText('\uE031\uE032-20K', { '\uE031': '2', '\uE032': '0' })).toBe('20-20K')
    expect(decodePuaText('\uE031\uE032K', { '\uE031': '2' })).toBeNull()
    expect(decodePuaText('20-40K', {})).toBe('20-40K')
  })

  it('位图相似度匹配要求高置信度、领先幅度和唯一数字', () => {
    const digits = digitMasks()
    expect(maskSimilarity(digits['7'], digits['7'])).toBe(1)
    expect(maskSimilarity(digits['7'], digits['8'])).toBe(0)

    expect(matchPuaMasks({ '\uE021': digits['7'] }, digits)).toEqual({ '\uE021': '7' })
    expect(matchPuaMasks({ '\uE021': digits['7'], '\uE022': digits['7'] }, digits)).toBeNull()
    expect(matchPuaMasks({ '\uE021': Array.from({ length: 100 }, () => 1) }, digits)).toBeNull()
  })

  it('非浏览器上下文或不确定字形时不会猜错薪资', async () => {
    await expect(decodePuaInPage({ text: '20-40K' })).resolves.toBe('20-40K')
    await expect(decodePuaInPage({ text: '\uE031\uE032K' })).resolves.toBeNull()
  })
})
