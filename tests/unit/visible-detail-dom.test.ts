import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { chromium, type Browser } from '@playwright/test'
import { extractVisibleDetailData } from '@/lib/visible-detail'

let browser: Browser

beforeAll(async () => {
  browser = await chromium.launch({ headless: true })
})

afterAll(async () => {
  await browser?.close()
})

async function extractFromHtml(html: string) {
  const page = await browser.newPage()
  try {
    await page.addInitScript(() => {
      Object.assign(globalThis, { __name: (fn: unknown) => fn })
    })
    await page.setContent(html)
    return await page.evaluate(
      extractVisibleDetailData as unknown as () => ReturnType<typeof extractVisibleDetailData>
    )
  } finally {
    await page.close()
  }
}

describe('真实 DOM 可见详情提取（Playwright Chromium）', () => {
  it('排除祖先 display:none、visibility:hidden 与 opacity:0 子树中的 JD、标签和招聘者', async () => {
    const detail = await extractFromHtml(`<!doctype html>
      <html>
        <head>
          <style>
            .vis-hidden { visibility: hidden; }
            .opacity-zero { opacity: 0; }
          </style>
        </head>
        <body>
          <div class="job-detail-section job-sec">
            <h2>职位描述</h2>
            <p>可见JD正文，负责前端架构与组件建设。</p>
            <div style="display:none">隐藏祖先JD内容不应出现</div>
            <div class="vis-hidden">隐藏可见性JD内容不应出现</div>
            <div class="opacity-zero">隐藏透明JD内容不应出现</div>
          </div>
          <div class="job-detail-section job-sec" style="display:none">
            <h2>职位描述</h2>
            <p>隐藏整段JD内容不应出现</p>
          </div>
          <div class="job-detail-section job-sec vis-hidden">
            <h2>职位描述</h2>
            <p>隐藏可见性整段JD不应出现</p>
          </div>
          <div class="job-detail-section job-sec opacity-zero">
            <h2>职位描述</h2>
            <p>隐藏透明度整段JD不应出现</p>
          </div>

          <div class="job-tags">
            <div class="tag-all">
              <span>React</span>
              <span>五险一金</span>
            </div>
          </div>
          <div style="display:none">
            <div class="job-tags"><div class="tag-all"><span>隐藏技能</span></div></div>
          </div>
          <div class="vis-hidden">
            <div class="job-tags"><div class="tag-all"><span>隐藏可见性技能</span></div></div>
          </div>
          <div class="opacity-zero">
            <div class="job-tags"><div class="tag-all"><span>隐藏透明技能</span></div></div>
          </div>

          <div style="display:none">
            <div class="job-boss-info">
              <span class="boss-name">隐藏姓名</span>
              <span class="boss-title">隐藏职位</span>
            </div>
          </div>
          <div class="vis-hidden">
            <div class="job-boss-info">
              <span class="boss-name">隐藏可见姓名</span>
              <span class="boss-title">隐藏可见职位</span>
            </div>
          </div>
          <div class="opacity-zero">
            <div class="job-boss-info">
              <span class="boss-name">隐藏透明姓名</span>
              <span class="boss-title">隐藏透明职位</span>
            </div>
          </div>
          <div class="job-boss-info">
            <span class="boss-name">王女士</span>
            <span class="boss-title">招聘经理</span>
          </div>
        </body>
      </html>`)

    expect(detail.description).toContain('可见JD正文')
    expect(detail.description).not.toContain('隐藏')
    expect(detail.skills).toEqual(['React'])
    expect(detail.benefits).toEqual(['五险一金'])
    expect(detail.recruiterName).toBe('王女士')
    expect(detail.recruiterTitle).toBe('招聘经理')
  })

  it('仅在隐藏子树中出现的字段不会被读取', async () => {
    const detail = await extractFromHtml(`<!doctype html>
      <html>
        <head>
          <style>
            .vis-hidden { visibility: hidden; }
            .opacity-zero { opacity: 0; }
          </style>
        </head>
        <body>
          <div style="display:none">
            <div class="job-sec">职位描述 隐藏JD</div>
            <div class="job-tags"><div class="tag-all"><span>隐藏技能</span></div></div>
            <div class="job-boss-info">
              <span class="boss-name">隐藏姓名</span>
              <span class="boss-title">隐藏职位</span>
            </div>
          </div>
          <div class="vis-hidden">
            <div class="job-sec">职位描述 隐藏可见JD</div>
            <div class="job-tags"><div class="tag-all"><span>隐藏可见技能</span></div></div>
            <div class="job-boss-info">
              <span class="boss-name">隐藏可见姓名</span>
              <span class="boss-title">隐藏可见职位</span>
            </div>
          </div>
          <div class="opacity-zero">
            <div class="job-sec">职位描述 隐藏透明JD</div>
            <div class="job-tags"><div class="tag-all"><span>隐藏透明技能</span></div></div>
            <div class="job-boss-info">
              <span class="boss-name">隐藏透明姓名</span>
              <span class="boss-title">隐藏透明职位</span>
            </div>
          </div>
        </body>
      </html>`)

    expect(detail.description).not.toContain('隐藏')
    expect(detail.skills).toEqual([])
    expect(detail.benefits).toEqual([])
    expect(detail.recruiterName).toBe('')
    expect(detail.recruiterTitle).toBe('')
  })

  it('排除 closed details 与 content-visibility:hidden 子树中的 JD、标签和招聘者，保留 summary', async () => {
    const detail = await extractFromHtml(`<!doctype html>
      <html>
        <head>
          <style>
            .cv-hidden { content-visibility: hidden; }
          </style>
        </head>
        <body>
          <div class="job-detail-section job-sec">
            <h2>职位描述</h2>
            <p>可见JD正文。</p>
            <details>
              <summary>展开更多</summary>
              <p>隐藏details JD内容不应出现</p>
            </details>
            <div style="content-visibility:hidden">
              <p>隐藏内联cv JD内容不应出现</p>
            </div>
            <div class="cv-hidden">
              <p>隐藏样式cv JD内容不应出现</p>
            </div>
          </div>
          <div class="job-tags">
            <div class="tag-all">
              <span>React</span>
            </div>
          </div>
          <details>
            <summary>展开更多</summary>
            <div class="job-tags"><div class="tag-all"><span>隐藏details技能</span></div></div>
            <div class="job-boss-info">
              <span class="boss-name">隐藏details姓名</span>
              <span class="boss-title">隐藏details职位</span>
            </div>
          </details>
          <div class="cv-hidden">
            <div class="job-tags"><div class="tag-all"><span>隐藏cv技能</span></div></div>
            <div class="job-boss-info">
              <span class="boss-name">隐藏cv姓名</span>
              <span class="boss-title">隐藏cv职位</span>
            </div>
          </div>
          <div class="job-boss-info">
            <span class="boss-name">王女士</span>
            <span class="boss-title">招聘经理</span>
          </div>
        </body>
      </html>`)

    expect(detail.description).toContain('可见JD正文')
    expect(detail.description).not.toContain('隐藏')
    expect(detail.description).toContain('展开更多')
    expect(detail.skills).toEqual(['React'])
    expect(detail.benefits).toEqual([])
    expect(detail.recruiterName).toBe('王女士')
    expect(detail.recruiterTitle).toBe('招聘经理')
  })

  it('open details 子节点仍可读取', async () => {
    const detail = await extractFromHtml(`<!doctype html>
      <html>
        <body>
          <div class="job-detail-section job-sec">
            <h2>职位描述</h2>
            <p>可见JD正文。</p>
            <details open>
              <summary>展开更多</summary>
              <p>开放details JD内容可见</p>
            </details>
          </div>
          <details open>
            <summary>展开更多</summary>
            <div class="job-boss-info">
              <span class="boss-name">李女士</span>
              <span class="boss-title">招聘主管</span>
            </div>
          </details>
        </body>
      </html>`)

    expect(detail.description).toContain('开放details JD内容可见')
    expect(detail.recruiterName).toBe('李女士')
    expect(detail.recruiterTitle).toBe('招聘主管')
  })
})
