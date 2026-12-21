import { expect, test } from '@playwright/test'

const inviteCode = process.env.INVITE_CODE ?? 'JOBLENS-INVITE-2026'

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('邮箱').fill('demo@joblens.local')
  await page.getByLabel('邀请码').fill(inviteCode)
  await page.getByRole('button', { name: '进入工作台' }).click()
  await expect(page).toHaveURL(/\/jobs/)
})

test('manual import creates a job', async ({ page }) => {
  await page.getByRole('button', { name: '导入 JD' }).first().click()
  await page.getByLabel('职位描述').fill([
    '职位名称：测试工程师',
    '公司名称：质量科技',
    '工作地点：上海',
    '薪资：18-28K',
    '熟悉 TypeScript 与自动化测试'
  ].join('\n'))
  await page.getByRole('button', { name: '导入并匹配' }).click()
  await expect(page.getByText('测试工程师').first()).toBeVisible()
})
