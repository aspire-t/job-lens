import { expect, test, type Page } from '@playwright/test'

const inviteCode = process.env.INVITE_CODE ?? 'JOBLENS-INVITE-2026'
const testTitle = '测试工程师'

async function countTestJobs(page: Page) {
  const response = await page.request.get(`/api/jobs?query=${encodeURIComponent(testTitle)}`)
  const data = await response.json() as { jobs: Array<{ id: string; title: string }> }
  return data.jobs.filter((job) => job.title === testTitle)
}

async function cleanupTestJobs(page: Page) {
  const jobs = await countTestJobs(page)
  await Promise.all(jobs.map((job) => page.request.delete(`/api/jobs/${job.id}`)))
  await expect.poll(async () => (await countTestJobs(page)).length).toBe(0)
}

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('邮箱').fill('demo@joblens.local')
  await page.getByLabel('邀请码').fill(inviteCode)
  await page.getByRole('button', { name: '进入工作台' }).click()
  await expect(page).toHaveURL(/\/jobs/)
  await cleanupTestJobs(page)
})

test.afterEach(async ({ page }) => {
  await cleanupTestJobs(page)
})

test('manual import creates a job and cleans it up', async ({ page }) => {
  await page.getByRole('button', { name: '导入 JD' }).first().click()
  await page.getByLabel('职位描述').fill([
    '职位名称：测试工程师',
    '公司名称：质量科技',
    '工作地点：上海',
    '薪资：18-28K',
    '熟悉 TypeScript 与自动化测试'
  ].join('\n'))
  await page.getByRole('button', { name: '导入并匹配' }).click()
  await expect(page.getByText(testTitle).first()).toBeVisible()
  await expect.poll(async () => (await countTestJobs(page)).length).toBe(1)
})

test('BOSS batch import writes a job and reports duplicates', async ({ page }) => {
  const item = {
    sourceUrl: 'https://www.zhipin.com/job_detail/e2e-batch.html',
    title: testTitle,
    company: '质量科技',
    city: '上海',
    salary: '18-28K',
    description: '负责自动化测试与质量工程建设，熟悉 TypeScript 与 Playwright。',
    confirmed: true
  }
  const body = { items: [item], confirmed: true }

  const first = await page.request.post('/api/imports/boss/batch', { data: body })
  expect(first.ok()).toBeTruthy()
  const firstData = await first.json() as { counts: { imported: number; duplicate: number; failed: number } }
  expect(firstData.counts.imported).toBe(1)
  await expect.poll(async () => (await countTestJobs(page)).length).toBe(1)

  const repeat = await page.request.post('/api/imports/boss/batch', { data: body })
  expect(repeat.ok()).toBeTruthy()
  const repeatData = await repeat.json() as { counts: { imported: number; duplicate: number; failed: number } }
  expect(repeatData.counts.duplicate).toBe(1)
  await expect.poll(async () => (await countTestJobs(page)).length).toBe(1)
})
