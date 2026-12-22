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
