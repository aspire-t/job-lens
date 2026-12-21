import { expect, test } from '@playwright/test'

const inviteCode = process.env.INVITE_CODE ?? 'JOBLENS-INVITE-2026'

test('invite login and job board isolation', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('邮箱').fill('demo@joblens.local')
  await page.getByLabel('邀请码').fill(inviteCode)
  await page.getByRole('button', { name: '进入工作台' }).click()
  await expect(page).toHaveURL(/\/jobs/)
  await expect(page.getByRole('heading', { name: '岗位看板' })).toBeVisible()
})
