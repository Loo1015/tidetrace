import { expect, test } from '@playwright/test';

test('renders bootstrap shell and switches themes without console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: '汐迹 · 人生记录本' })).toBeVisible();
  await page.getByRole('button', { name: '星河档案馆' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'c');
  expect(errors).toEqual([]);
});
