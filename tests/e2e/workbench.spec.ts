import fs from 'node:fs';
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

test('Desk workbench routes inbox card with undo, creates beat via quick capture, and edits in BeatEditor', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);
  await openDemoArchive(page);

  await page.locator('#side-nav').getByRole('link', { name: '02 工作台' }).click();
  await expect(page).toHaveURL(/#\/desk$/);
  await expect(page.getByRole('heading', { name: '02 · 工作台' })).toBeVisible();

  const inboxCards = page.locator('.desk-mail-card');
  const inboxBadge = page.getByTestId('outliner-inbox-count');
  await expect(inboxCards).toHaveCount(4);
  await expect(inboxBadge).toHaveText('4');

  // 定位「大三开学前妈妈塞进包里的煮鸡蛋」，一键投递到「珞珈山下四年」
  const eggCard = inboxCards.filter({ hasText: '大三开学前妈妈塞进包里的煮鸡蛋' });
  await expect(eggCard).toBeVisible();
  await eggCard.getByRole('button', { name: '投递到「珞珈山下四年」' }).click();

  await expect(inboxCards).toHaveCount(3);
  await expect(inboxBadge).toHaveText('3');

  // 点击 Toast 中的「撤回」按钮恢复至 4 条
  await page.locator('#notice').getByRole('button', { name: '撤回' }).click();
  await expect(inboxCards).toHaveCount(4);
  await expect(inboxBadge).toHaveText('4');

  // 顶部随手记快速创建一条新瞬间
  const quickInput = page.getByPlaceholder('随手记一句，Enter 直接收进收件箱');
  await quickInput.fill('深夜雨后路过法桐小巷');
  await quickInput.press('Enter');
  await expect(inboxCards).toHaveCount(5);

  // 打开该瞬间并在 DeskBeatEditor 中修改标题与经过并保存
  const newCard = inboxCards.filter({ hasText: '深夜雨后路过法桐小巷' });
  await newCard.getByRole('button', { name: '打开编辑' }).click();

  const editor = page.locator('.desk-editor');
  await expect(editor).toBeVisible();
  await editor.getByLabel('标题').fill('雨夜法桐与暖黄路灯');
  await editor.getByLabel('发生了什么').fill('下班路上雨刚停，梧桐叶子滴着水珠，路灯把积水照得亮晶晶的。');
  await editor.getByRole('button', { name: '保存瞬间' }).click();

  // 新标题立即同步出现在左侧大纲树中
  await expect(page.locator('.desk-outliner')).toContainText('雨夜法桐与暖黄路灯');

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
  expect(errors.failedRequests).toEqual([]);
});

test('Dragonfly Agent Bot extracts proposal, commits with undo toast, and syncs Quiet Mode with Archive page', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);
  await openDemoArchive(page);

  // 打开右下角竹蜻蜓小汐面板，默认对话流处于折叠状态
  await page.locator('.tbot-orb-btn').click();
  const panel = page.getByRole('dialog', { name: '小汐陪伴整理面板' });
  await expect(panel).toBeVisible();
  await expect(panel.locator('.tbot-log')).toHaveCount(0);
  await expect(panel.getByRole('button', { name: '展开对话' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );

  // 输入回忆文本并生成待审批提案
  await panel.getByLabel('向小汐随手记录一段回忆').fill('2012年9月在武汉和周舟吃热干面');
  await panel.getByRole('button', { name: '整理成提案' }).click();

  const card = panel.locator('.tbot-proposal-card');
  await expect(card).toBeVisible();
  await expect(card.getByLabel('提案日期')).toHaveValue('2012-09');
  await expect(
    card.getByRole('group', { name: '提到的人物' }).getByRole('button', { name: '周舟' }),
  ).toHaveAttribute('aria-pressed', 'true');
  const recActBtn = card
    .getByRole('group', { name: '归属哪一幕' })
    .getByRole('button', { name: /珞珈山下四年.*✦ 推荐/ });
  await expect(recActBtn).toBeVisible();
  await expect(recActBtn).toHaveAttribute('aria-pressed', 'true');

  // 确认入库，弹出含「撤回」的 Toast，且档案瞬间总数从 30 增至 31
  await card.getByRole('button', { name: '✓ 确认入库' }).click();
  await expect(page.locator('#notice').getByRole('button', { name: '撤回' })).toBeVisible();

  // 在 Bot 面板内切换安静模式，随后切到 06 档案确认开关完全联动且瞬间数为 31
  const botQuietBtn = panel.getByRole('button', { name: '安静模式' });
  await expect(botQuietBtn).toHaveAttribute('aria-pressed', 'false');
  await botQuietBtn.click();
  await expect(botQuietBtn).toHaveAttribute('aria-pressed', 'true');

  await page.locator('#side-nav').getByRole('link', { name: '06 档案' }).click();
  await expect(page).toHaveURL(/#\/archive$/);
  await expect(page.getByRole('switch', { name: '竹蜻蜓安静模式' })).toBeChecked();
  await expect(page.locator('.archive-stat-item', { hasText: '瞬间' }).locator('.archive-stat-val')).toHaveText('31');

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
  expect(errors.failedRequests).toEqual([]);
});

test('Archive page edits title, exports non-empty portable ZIP backup, and switches theme via Archive group', async ({
  page,
}) => {
  const errors = attachErrorCollectors(page);
  await openDemoArchive(page);

  await page.locator('#side-nav').getByRole('link', { name: '06 档案' }).click();
  await expect(page).toHaveURL(/#\/archive$/);
  await expect(page.getByRole('heading', { name: '本地档案与备份' })).toBeVisible();

  // 修改档案标题并保存
  const titleInput = page.getByLabel('档案标题');
  await titleInput.fill('苏屿的珍藏人生本');
  await page.getByRole('button', { name: '保存标题' }).click();
  await expect(page.locator('.mast-archive-title')).toHaveText('苏屿的珍藏人生本');

  // 导出便携 ZIP 备份并验证文件名与非零字节大小
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出便携 ZIP 备份' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.zip$/);
  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  expect(fs.statSync(filePath!).size).toBeGreaterThan(0);

  // 通过档案偏好主题选择分组切换主题并验证 html[data-theme]
  const themeGroup = page.getByRole('group', { name: '档案偏好主题选择' });
  await themeGroup.getByRole('button', { name: /暮色放映厅/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'b');

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
  expect(errors.failedRequests).toEqual([]);
});
