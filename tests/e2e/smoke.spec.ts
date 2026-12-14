import { expect, test } from '@playwright/test';

test('desktop welcome switches themes, loads 38 demo assets, navigates shell, toggles privacy, and enters personal timeline', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedRequests: string[] = [];
  const loadedDemoAssets = new Set<string>();

  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('requestfailed', (req) => {
    failedRequests.push(`${req.url()} (${req.failure()?.errorText ?? 'failed'})`);
  });
  page.on('response', (res) => {
    const url = res.url();
    if (url.includes('/demo-assets/cn/')) {
      if (res.status() === 200) {
        loadedDemoAssets.add(new URL(url).pathname);
      } else {
        failedRequests.push(`${url} (HTTP ${res.status()})`);
      }
    }
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: '汐迹 · 人生记录本' })).toBeVisible();

  await page.getByRole('button', { name: '星河档案馆' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'c');

  await page.getByRole('button', { name: '体验交互式示例 · 苏屿的人生记录本' }).click();

  await expect(page.locator('.mast-archive-title')).toHaveText('苏屿的人生记录本');
  await expect(page).toHaveURL(/#\/timeline$/);

  const sideNav = page.locator('#side-nav');
  await expect(sideNav.getByRole('link', { name: '01 时间线' })).toBeVisible();
  await expect(sideNav.getByRole('link', { name: '02 工作台' })).toBeVisible();
  await expect(sideNav.getByRole('link', { name: '03 人物' })).toBeVisible();
  await expect(sideNav.getByRole('link', { name: '04 星图' })).toBeVisible();
  await expect(sideNav.getByRole('link', { name: '05 纪念馆' })).toBeVisible();
  await expect(sideNav.getByRole('link', { name: '06 档案' })).toBeVisible();
  await expect(sideNav.locator('.inbox-unread')).toBeVisible();

  // 全部 38 张离线示例影像必须全部成功加载
  expect(loadedDemoAssets.size).toBe(38);
  expect(failedRequests).toEqual([]);

  // 切换路由
  await sideNav.getByRole('link', { name: '03 人物' }).click();
  await expect(page).toHaveURL(/#\/people$/);
  await expect(page.getByRole('heading', { name: '生命里的人' })).toBeVisible();

  await sideNav.getByRole('link', { name: '06 档案' }).click();
  await expect(page).toHaveURL(/#\/archive$/);
  await expect(page.getByRole('heading', { name: '本地档案与备份' })).toBeVisible();

  // 快捷键 P 切换隐私隐匿模式
  await page.keyboard.press('p');
  await expect(page.locator('html')).toHaveClass(/photos-hidden/);
  await page.keyboard.press('P');
  await expect(page.locator('html')).not.toHaveClass(/photos-hidden/);

  // 点击示例顶栏主按钮切入个人浏览器档案并回到时间线
  await page.getByRole('button', { name: '进入我的时间线' }).click();
  await expect(page).toHaveURL(/#\/timeline$/);
  await expect(page.locator('.mast-archive-title')).toHaveText('汐迹 · 人生记录本');
  await expect(page.locator('.demo-badge')).toHaveCount(0);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(failedRequests).toEqual([]);
});

test('mobile viewport renders MobileGuidancePage and allows bypassing to welcome page', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');

  await expect(page.locator('.mobile-guidance')).toBeVisible();
  await expect(page.getByRole('button', { name: '仍要预览桌面版' })).toBeVisible();

  await page.getByRole('button', { name: '仍要预览桌面版' }).click();
  await expect(page.getByRole('heading', { name: '汐迹 · 人生记录本' })).toBeVisible();

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
