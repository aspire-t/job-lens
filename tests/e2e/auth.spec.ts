import { expect, test } from '@playwright/test'

test('email login and job board isolation', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('邮箱').fill('demo@joblens.local')
  await page.getByRole('button', { name: '进入工作台' }).click()
  await expect(page).toHaveURL(/\/jobs/)
  await expect(page.getByRole('heading', { name: '岗位看板' })).toBeVisible()
})
