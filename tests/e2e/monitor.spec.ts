import { expect, test } from '@playwright/test'

const inviteCode = process.env.INVITE_CODE ?? 'JOBLENS-INVITE-2026'

test('preferences and watchlist work together', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('邮箱').fill('demo@joblens.local')
  await page.getByLabel('邀请码').fill(inviteCode)
  await page.getByRole('button', { name: '进入工作台' }).click()
  await expect(page).toHaveURL(/\/jobs/)

  await page.getByRole('link', { name: '偏好匹配' }).click()
  await page.getByLabel('关键词', { exact: true }).fill('React,TypeScript')
  await page.getByRole('button', { name: '保存并重新匹配' }).click()
  await expect(page.getByText('偏好已保存，已重新计算匹配分')).toBeVisible()

  await page.getByRole('link', { name: '监控中心' }).click()
  await expect(page.getByRole('heading', { name: '监控中心' })).toBeVisible()
})
