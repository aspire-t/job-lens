import { chromium, type Page } from '@playwright/test'
import { mkdirSync } from 'fs'
import { resolve } from 'path'
import { parseFreshness } from '../src/lib/freshness'

type Args = {
  url: string
  profile: string
  api: string
  email: string
  inviteCode: string
  confirmed: boolean
  auto: boolean
}

function parseArgs(): Args {
  const params = new Map<string, string>()
  process.argv.slice(2).forEach((item, index, all) => {
    if (!item.startsWith('--')) return
    const key = item.slice(2)
    const next = all[index + 1]
    if (next && !next.startsWith('--')) params.set(key, next)
  })
  return {
    url: params.get('url') ?? '',
    profile: resolve(params.get('profile') ?? './.boss-profile'),
    api: params.get('api') ?? 'http://127.0.0.1:3000',
    email: params.get('email') ?? 'demo@joblens.local',
    inviteCode: params.get('invite') ?? process.env.INVITE_CODE ?? 'JOBLENS-INVITE-2026',
    confirmed: params.get('confirm') === 'true',
    auto: params.get('auto') === 'true'
  }
}

function text(page: Page, selectors: string[]) {
  return page.evaluate((items) => {
    for (const selector of items) {
      const element = document.querySelector(selector)
      const value = element?.textContent?.trim()
      if (value) return value
    }
    return ''
  }, selectors)
}

async function readFreshness(page: Page) {
  const bodyText = await page.evaluate(() => document.body?.innerText ?? '')
  return parseFreshness(bodyText)
}

async function extractJob(page: Page) {
  const title = await text(page, ['h1', '.job-title', '[class*="job-title"]', '[class*="job-name"]'])
  const company = await text(page, ['.company-name', '[class*="company-name"]', '[class*="brand-name"]'])
  const salary = await text(page, ['.salary', '[class*="salary"]', '[class*="job-salary"]'])
  const city = await text(page, ['.job-address', '[class*="job-address"]', '[class*="location"]', '[class*="city"]'])
  const experience = await text(page, ['.job-experience', '[class*="experience"]'])
  const degree = await text(page, ['.job-degree', '[class*="degree"]'])
  const description = await text(page, ['.job-detail', '.job-description', '[class*="job-detail"]', '[class*="job-description"]', 'article'])
  const freshness = await readFreshness(page)
  return { title, company, city, salary, experience, degree, description, ...freshness }
}

async function postJson(url: string, body: unknown, cookie?: string) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(cookie ? { cookie } : {})
    },
    body: JSON.stringify(body)
  })
  const data = await response.json() as { error?: string; jobId?: string; score?: number }
  if (!response.ok) throw new Error(data.error ?? `请求失败：${response.status}`)
  return data
}

async function main() {
  const args = parseArgs()
  if (!args.url) {
    console.error('用法：npm run import:boss -- --url "BOSS 职位链接" --confirm true')
    process.exit(1)
  }
  if (!args.confirmed) {
    console.error('请确认你主动触发本次导入：追加 --confirm true')
    process.exit(1)
  }

  mkdirSync(args.profile, { recursive: true })
  const context = await chromium.launchPersistentContext(args.profile, {
    headless: false,
    viewport: { width: 1365, height: 900 }
  })
  const page = context.pages()[0] ?? await context.newPage()
  await page.goto(args.url, { waitUntil: 'domcontentloaded' })
  if (args.auto) {
    await page.waitForTimeout(3000)
  } else {
    console.log('请在浏览器中确认已登录 BOSS 直聘且职位详情可见，然后在终端按回车继续。')
    await new Promise<void>((resolve) => process.stdin.once('data', () => resolve()))
  }
  const job = await extractJob(page)
  await context.close()

  if (!job.title || !job.company || !job.description) {
    console.error('未能从当前页面读取职位信息。请确认页面已登录、职位详情可见，然后重试。')
    process.exit(1)
  }

  const login = await fetch(`${args.api}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: args.email, inviteCode: args.inviteCode })
  })
  const cookie = login.headers.get('set-cookie')?.split(';')[0]
  if (!login.ok || !cookie) throw new Error('职览登录失败，请检查邮箱与邀请码')

  const result = await postJson(`${args.api}/api/imports/boss`, {
    sourceUrl: args.url,
    title: job.title,
    company: job.company,
    city: job.city || '未注明',
    salary: job.salary || '面议',
    experience: job.experience || '未注明',
    degree: job.degree || '未注明',
    description: job.description,
    publishStatus: job.publishStatus,
    postedAt: job.postedAt,
    hrActiveLabel: job.hrActiveLabel,
    confirmed: true
  }, cookie)

  console.log(JSON.stringify({ ok: true, jobId: result.jobId, score: result.score }, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
