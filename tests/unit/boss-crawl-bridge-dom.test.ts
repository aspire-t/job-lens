import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { chromium, type Browser } from '@playwright/test'
import { EXTRACT_JS } from '../../scripts/lib/boss-crawl/bridge'
import {
  matchesCompanyFilter,
  parseCompanyFilter,
  selectBossCards
} from '../../scripts/lib/boss-crawl/query'

type ExtractedJob = {
  sourceUrl: string
  title: string
  company: string
  city: string
  salary: string
  experience: string
  degree: string
  description: string
  rawText?: string
}

type ExtractPayload = {
  jobs: ExtractedJob[]
  signal: { kind: string; reason: string | null }
  textExcerpt?: string
}

let browser: Browser

beforeAll(async () => {
  browser = await chromium.launch({ headless: true })
})

afterAll(async () => {
  await browser?.close()
})

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

async function extractHtml(html: string): Promise<ExtractPayload> {
  const page = await browser.newPage()
  try {
    await page.setContent(html)
    const raw = await page.evaluate(EXTRACT_JS as unknown as string)
    return JSON.parse(String(raw)) as ExtractPayload
  } finally {
    await page.close()
  }
}

function cardHtml(content: string, href = 'https://www.zhipin.com/job_detail/abcdef1234567890.html') {
  return `<!doctype html><html><body>
    <ul class="rec-job-list">
      <li class="job-card-box">
        <a href="${href}">前端工程师</a>
        ${content}
      </li>
    </ul>
  </body></html>`
}

function cardFromLines(lines: string[]) {
  const [title, ...rest] = lines
  const content = rest.map((line) => `<div>${escapeHtml(line)}</div>`).join('')
  return `<!doctype html><html><body>
    <ul class="rec-job-list">
      <li class="job-card-box">
        <a href="https://www.zhipin.com/job_detail/abcdef1234567890.html">${escapeHtml(title)}</a>
        ${content}
      </li>
    </ul>
  </body></html>`
}

describe('真实 DOM EXTRACT_JS 可见公司提取（Playwright Chromium）', () => {
  it('opacity:0 公司节点不会通过卡片回退文本泄漏公司名，公司过滤不会选中', async () => {
    const payload = await extractHtml(cardHtml(`
      <div>20-30K</div>
      <div class="company-name" style="opacity:0">字节跳动</div>
      <div>互联网</div>
      <div>1000-9999人</div>
    `))
    expect(payload.jobs).toHaveLength(1)
    expect(payload.jobs[0].company).toBe('')
    expect(payload.jobs[0].description).not.toContain('字节跳动')
    expect(payload.jobs[0].rawText ?? '').not.toContain('字节跳动')
    expect(matchesCompanyFilter(payload.jobs[0].company, parseCompanyFilter('字节跳动'))).toBe(false)
    const selection = selectBossCards({
      jobs: payload.jobs,
      companyFilters: parseCompanyFilter('字节跳动'),
      isProcessed: () => false,
      collectedKeys: []
    })
    expect(selection.selected).toHaveLength(0)
    expect(selection.filteredOut).toBe(1)
  })

  it('aria-hidden=true 公司节点不会通过卡片回退文本泄漏公司名，公司过滤不会选中', async () => {
    const payload = await extractHtml(cardHtml(`
      <div>20-30K</div>
      <div class="company-name" aria-hidden="true">字节跳动</div>
      <div>互联网</div>
      <div>1000-9999人</div>
    `))
    expect(payload.jobs).toHaveLength(1)
    expect(payload.jobs[0].company).toBe('')
    expect(payload.jobs[0].description).not.toContain('字节跳动')
    const selection = selectBossCards({
      jobs: payload.jobs,
      companyFilters: parseCompanyFilter('字节跳动'),
      isProcessed: () => false,
      collectedKeys: []
    })
    expect(selection.selected).toHaveLength(0)
    expect(selection.filteredOut).toBe(1)
  })

  it('可见公司节点内 opacity:0 子节点不会泄漏到公司名与卡片文本', async () => {
    const payload = await extractHtml(cardHtml(`
      <div>20-30K</div>
      <div class="company-name">字节跳动<span style="opacity:0">隐藏透明后缀</span></div>
      <div>互联网</div>
      <div>1000-9999人</div>
    `))
    expect(payload.jobs).toHaveLength(1)
    expect(payload.jobs[0].company).toBe('字节跳动')
    expect(payload.jobs[0].company).not.toContain('隐藏')
    expect(payload.jobs[0].description).not.toContain('隐藏透明后缀')
    expect(payload.jobs[0].rawText ?? '').not.toContain('隐藏透明后缀')
  })

  it('可见公司节点内 aria-hidden 子节点不会泄漏到公司名与卡片文本', async () => {
    const payload = await extractHtml(cardHtml(`
      <div>20-30K</div>
      <div class="company-name">字节跳动<span aria-hidden="true">隐藏aria后缀</span></div>
      <div>互联网</div>
      <div>1000-9999人</div>
    `))
    expect(payload.jobs).toHaveLength(1)
    expect(payload.jobs[0].company).toBe('字节跳动')
    expect(payload.jobs[0].company).not.toContain('隐藏')
    expect(payload.jobs[0].description).not.toContain('隐藏aria后缀')
    expect(payload.jobs[0].rawText ?? '').not.toContain('隐藏aria后缀')
  })
})

describe('真实 DOM EXTRACT_JS 正向证据公司回退（Playwright Chromium）', () => {
  it('仅接受紧邻公司元数据的候选，不受技能/招聘者/尾部噪声干扰', async () => {
    const payload = await extractHtml(cardFromLines([
      '前端工程师', '20-30K', '上海·浦东新区', '3-5年', '本科',
      'React', '字节跳动', '互联网', '1000-9999人', '刚刚活跃', '王女士', '软件开发'
    ]))
    expect(payload.jobs).toHaveLength(1)
    expect(payload.jobs[0].company).toBe('字节跳动')
    expect(payload.jobs[0].city).toBe('上海')
    const selection = selectBossCards({
      jobs: payload.jobs,
      companyFilters: parseCompanyFilter('字节跳动'),
      isProcessed: () => false,
      collectedKeys: []
    })
    expect(selection.selected).toHaveLength(1)
    expect(selection.filteredOut).toBe(0)
  })

  it('技能 Rust 在真实公司之前时仍选中公司', async () => {
    const payload = await extractHtml(cardFromLines([
      '前端工程师', '20-30K', '上海·浦东新区', '3-5年', '本科',
      'Rust', '字节跳动', '互联网', '1000-9999人'
    ]))
    expect(payload.jobs[0].company).toBe('字节跳动')
    const selection = selectBossCards({
      jobs: payload.jobs,
      companyFilters: parseCompanyFilter('字节跳动'),
      isProcessed: () => false,
      collectedKeys: []
    })
    expect(selection.selected).toHaveLength(1)
    expect(selection.filteredOut).toBe(0)
  })

  it('公司后仅跟融资阶段元数据时也能识别', async () => {
    const payload = await extractHtml(cardFromLines([
      '前端工程师', '20-30K', '上海·浦东新区', '3-5年', '本科',
      '字节跳动', '未融资'
    ]))
    expect(payload.jobs[0].company).toBe('字节跳动')
    const selection = selectBossCards({
      jobs: payload.jobs,
      companyFilters: parseCompanyFilter('字节跳动'),
      isProcessed: () => false,
      collectedKeys: []
    })
    expect(selection.selected).toHaveLength(1)
  })

  it('仅有技能、融资阶段或岗位名称噪声时返回空公司且过滤不选中', async () => {
    for (const noiseLine of ['Rust', 'A轮', '技术支持']) {
      const payload = await extractHtml(cardFromLines([
        '前端工程师', '20-30K', '上海·浦东新区', '3-5年', '本科',
        noiseLine
      ]))
      expect(payload.jobs[0].company, noiseLine).toBe('')
      const selection = selectBossCards({
        jobs: payload.jobs,
        companyFilters: parseCompanyFilter(noiseLine),
        isProcessed: () => false,
        collectedKeys: []
      })
      expect(selection.selected, noiseLine).toHaveLength(0)
      expect(selection.filteredOut, noiseLine).toBe(1)
    }
  })

  it('技能紧邻公司元数据时也不被误判为公司', async () => {
    const payload = await extractHtml(cardFromLines([
      '前端工程师', '20-30K', '上海·浦东新区', '3-5年', '本科',
      'Rust', '1000-9999人', '刚刚活跃', '软件开发'
    ]))
    expect(payload.jobs[0].company).toBe('')
  })

  it('多个真实公司候选存在歧义时返回空公司', async () => {
    const adjacent = await extractHtml(cardFromLines([
      '前端工程师', '20-30K', '上海·浦东新区', '3-5年', '本科',
      '字节跳动', '腾讯', '1000-9999人'
    ]))
    expect(adjacent.jobs[0].company).toBe('')
    const split = await extractHtml(cardFromLines([
      '前端工程师', '20-30K', '上海·浦东新区', '3-5年', '本科',
      '字节跳动', '互联网', '腾讯', '1000-9999人'
    ]))
    expect(split.jobs[0].company).toBe('')
  })
})

describe('真实 DOM EXTRACT_JS 隐藏子树合规边界：closed details / content-visibility（Playwright Chromium）', () => {
  it('closed details 内隐藏公司与风险文案不进入 description/rawText/textExcerpt，也不触发 risk', async () => {
    const payload = await extractHtml(cardHtml(`
      <div>20-30K</div>
      <details>
        <summary>展开更多</summary>
        <div class="company-name">隐藏公司有限公司</div>
        <div>请完成安全验证</div>
      </details>
      <div>互联网</div>
      <div>1000-9999人</div>
    `))
    expect(payload.jobs).toHaveLength(1)
    expect(payload.jobs[0].company).not.toContain('隐藏公司')
    expect(payload.jobs[0].company).not.toContain('安全验证')
    expect(payload.jobs[0].description).not.toContain('隐藏公司')
    expect(payload.jobs[0].description).not.toContain('安全验证')
    expect(payload.jobs[0].rawText ?? '').not.toContain('隐藏公司')
    expect(payload.jobs[0].rawText ?? '').not.toContain('安全验证')
    expect(payload.signal.kind).toBe('ok')
    expect(payload.textExcerpt ?? '').not.toContain('隐藏公司')
    expect(payload.textExcerpt ?? '').not.toContain('安全验证')
  })

  it('closed details 的可见 summary 保持可读，open details 子节点保持可见', async () => {
    const closed = await extractHtml(cardHtml(`
      <div>20-30K</div>
      <details>
        <summary>展开更多</summary>
        <div>隐藏后缀</div>
      </details>
      <div>互联网</div>
      <div>1000-9999人</div>
    `))
    expect(closed.jobs[0].description).toContain('展开更多')
    expect(closed.jobs[0].rawText ?? '').toContain('展开更多')
    expect(closed.jobs[0].description).not.toContain('隐藏后缀')

    const open = await extractHtml(cardHtml(`
      <div>20-30K</div>
      <details open>
        <summary>展开更多</summary>
        <div class="company-name">开放公司</div>
        <div>22-28K</div>
      </details>
      <div>互联网</div>
      <div>1000-9999人</div>
    `))
    expect(open.jobs[0].company).toBe('开放公司')
    expect(open.jobs[0].description).toContain('开放公司')
  })

  it('content-visibility:hidden 内联与样式表子树不会泄漏公司/风险文案', async () => {
    const inline = await extractHtml(cardHtml(`
      <div>20-30K</div>
      <div style="content-visibility:hidden">
        <div class="company-name">隐藏公司</div>
        <div>请完成安全验证</div>
      </div>
      <div>互联网</div>
      <div>1000-9999人</div>
    `))
    expect(inline.jobs).toHaveLength(1)
    expect(inline.jobs[0].company).toBe('')
    expect(inline.jobs[0].description).not.toContain('隐藏公司')
    expect(inline.jobs[0].description).not.toContain('安全验证')
    expect(inline.jobs[0].rawText ?? '').not.toContain('隐藏公司')
    expect(inline.signal.kind).toBe('ok')
    expect(inline.textExcerpt ?? '').not.toContain('安全验证')

    const sheet = await extractHtml(`<!doctype html><html><head><style>
      .cv-hidden { content-visibility: hidden; }
    </style></head><body>
      <ul class="rec-job-list">
        <li class="job-card-box">
          <a href="https://www.zhipin.com/job_detail/abcdef1234567890.html">前端工程师</a>
          <div>20-30K</div>
          <div class="cv-hidden">
            <div class="company-name">隐藏样式公司</div>
            <div>请完成安全验证</div>
          </div>
          <div class="company-name">可见公司</div>
          <div>互联网</div>
          <div>1000-9999人</div>
        </li>
      </ul>
    </body></html>`)
    expect(sheet.jobs).toHaveLength(1)
    expect(sheet.jobs[0].company).toBe('可见公司')
    expect(sheet.jobs[0].description).not.toContain('隐藏样式公司')
    expect(sheet.jobs[0].description).not.toContain('安全验证')
    expect(sheet.signal.kind).toBe('ok')
    expect(sheet.textExcerpt ?? '').not.toContain('安全验证')
  })
})
