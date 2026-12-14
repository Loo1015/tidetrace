import { type Page, expect, test } from '@playwright/test';

interface ErrorCollectors {
  consoleErrors: string[];
  pageErrors: string[];
  failedRequests: string[];
}

function attachErrorCollectors(page: Page): ErrorCollectors {
  const collectors: ErrorCollectors = {
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
  };
  page.on('pageerror', (err) => collectors.pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') collectors.consoleErrors.push(msg.text());
  });
  page.on('requestfailed', (req) => {
    collectors.failedRequests.push(`${req.url()} (${req.failure()?.errorText ?? 'failed'})`);
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      collectors.failedRequests.push(`${res.url()} (HTTP ${res.status()})`);
    }
  });
  return collectors;
}

async function openDemoArchive(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: '体验交互式示例 · 苏屿的人生记录本' }).click();
  await expect(page.locator('.mast-archive-title')).toHaveText('苏屿的人生记录本');
  await expect(page).toHaveURL(/#\/timeline$/);
}

test('Timeline renders 5 acts and featured cards, and supports layered DetailDrawer + Lightbox Esc unwinding', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);
  await openDemoArchive(page);

  await expect(page.locator('.act-band')).toHaveCount(5);
  await expect(page.locator('.film-event')).toHaveCount(16);
  await expect(page.locator('.beat-tick')).toHaveCount(10);

  // 点击第一张精选相纸卡，打开三段式详情抽屉
  await page.locator('.film-event .film-card-btn').first().click();
  const drawer = page.getByRole('dialog', { name: '详情速览' });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText('发生了什么')).toBeVisible();
  await expect(drawer.getByText('当时的感受')).toBeVisible();
  await expect(drawer.getByText('后来的回响')).toBeVisible();

  // 点击抽屉内照片打开全屏 Lightbox（原生 dialog[open]）
  await drawer.locator('.drawer-media-btn').first().click();
  const lightbox = page.locator('dialog.lb[open]');
  await expect(lightbox).toBeVisible();

  // i 键切换信息侧栏，+ 按钮缩放照片
  await page.keyboard.press('i');
  await expect(lightbox.locator('.lb-info')).toBeVisible();
  await lightbox.getByRole('button', { name: '放大' }).click();
  await expect(lightbox.locator('.lb-zoom-readout')).toHaveText('125%');

  // 第 1 次 Esc 仅关闭 Lightbox，DetailDrawer 保持可见
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog.lb[open]')).toHaveCount(0);
  await expect(drawer).toBeVisible();

  // 第 2 次 Esc 关闭 DetailDrawer
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
  expect(errors.failedRequests).toEqual([]);
});

test('People directory lists 10 demo people, filters by category, shows detail beats, and persists created person', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);
  await openDemoArchive(page);

  await page.locator('#side-nav').getByRole('link', { name: '03 人物' }).click();
  await expect(page).toHaveURL(/#\/people$/);
  await expect(page.getByRole('heading', { name: '生命里的人' })).toBeVisible();
  await expect(page.locator('.person-card')).toHaveCount(10);

  // 分类筛选：亲人（林真、苏建国）
  await page.getByRole('group', { name: '按分类筛选人物' }).getByRole('button', { name: '亲人' }).click();
  await expect(page.locator('.person-card')).toHaveCount(2);

  // 进入人物详情页查看关联瞬间
  await page.locator('.person-card-link', { hasText: '林真' }).click();
  await expect(page).toHaveURL(/#\/person\//);
  await expect(page.getByRole('heading', { name: '林真' })).toBeVisible();
  expect(await page.locator('.act-beat-card').count()).toBeGreaterThan(0);

  // 返回人物列表并新增人物，验证跨路由持久化
  await page.getByRole('link', { name: '← 返回人物列表' }).click();
  await expect(page).toHaveURL(/#\/people$/);

  await page.getByRole('button', { name: '新增人物' }).click();
  await page.getByLabel('姓名 *').fill('林川');
  await page.getByLabel('身份与相处').fill('摄影同好');
  await page.getByRole('button', { name: '保存人物' }).click();

  await expect(page.locator('.person-card')).toHaveCount(11);
  await page.locator('.person-card-link', { hasText: '林川' }).click();
  await expect(page).toHaveURL(/#\/person\//);
  await expect(page.getByRole('heading', { name: '林川' })).toBeVisible();

  await page.getByRole('link', { name: '← 返回人物列表' }).click();
  await expect(page).toHaveURL(/#\/people$/);
  await expect(page.locator('.person-card')).toHaveCount(11);
  await expect(page.locator('.person-card-link', { hasText: '林川' })).toBeVisible();

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
  expect(errors.failedRequests).toEqual([]);
});

test('StarMap renders star nodes & Self star, activates constellation mesh, and opens StarPeekCard', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);
  await openDemoArchive(page);

  await page.locator('#side-nav').getByRole('link', { name: '04 星图' }).click();
  await expect(page).toHaveURL(/#\/starmap$/);
  await expect(page.locator('.star-person')).toHaveCount(10);
  await expect(page.locator('.star-self')).toBeVisible();

  // 点击「我自己」常明星点亮星网贝塞尔曲线
  await page.locator('.star-self').click();
  expect(await page.locator('svg.starmap-svg path.mesh-arc').count()).toBeGreaterThan(0);

  // 点击任意人物星点弹出悬浮 StarPeekCard
  await page.locator('.star-person').first().click();
  const peek = page.locator('.star-peek-card');
  await expect(peek).toBeVisible();
  await expect(peek.getByRole('link', { name: '查看人物档案' })).toBeVisible();

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
  expect(errors.failedRequests).toEqual([]);
});

test('Memorial wall switches to year grouping and cycles all 30 demo photos in Lightbox', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);
  await openDemoArchive(page);

  await page.locator('#side-nav').getByRole('link', { name: '05 纪念馆' }).click();
  await expect(page).toHaveURL(/#\/memorial$/);
  await expect(page.locator('.memorial-tile')).toHaveCount(30);

  // 切换到按年份分组
  await page.getByRole('button', { name: '按年份分组' }).click();
  await expect(page.locator('.memorial-group').first()).toContainText('2024 年');

  // 点击首张相纸打开灯箱，确认总数 30，按 ArrowRight 翻至第 2 张，按 Esc 关闭
  await page.locator('.memorial-media-btn').first().click();
  const lightbox = page.locator('dialog.lb[open]');
  await expect(lightbox).toBeVisible();
  await expect(lightbox.getByTestId('lb-counter')).toHaveText('01 / 30');

  await page.keyboard.press('ArrowRight');
  await expect(lightbox.getByTestId('lb-counter')).toHaveText('02 / 30');

  await page.keyboard.press('Escape');
  await expect(page.locator('dialog.lb[open]')).toHaveCount(0);

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
  expect(errors.failedRequests).toEqual([]);
});
