# 汐迹（Tidetrace）四层标准卡片模板与矢量素材库规范

> **对应文件**：`frontend/cards.css`（样式模板）、`frontend/card-kit.js`（`TidetraceVectors` 矢量库 + `TidetraceCards` 卡片构造工厂）。
> **核心原则**：以后新建任何卡片，优先复用以下 L1–L4 模板与内联 SVG 矢量，严禁手写散乱圆角/阴影/外链图标，严禁使用 `innerHTML`。

---

## 一、四层卡片选型速查表

| 层级 | 类名 / 工厂方法 | 视觉气质 | 适用场景 |
|---|---|---|---|
| **L1 · 记忆相纸卡** | `.tt-card-paper` / `TidetraceCards.paper(...)` | 实体暖纸面、微压痕阴影、和纸胶带或相角护角 | 拍立得瞬间卡、人物方卡、精选展品卡 |
| **L2 · 信笺与邮筒卡** | `.tt-card-mail` / `TidetraceCards.mail(...)` | 信封语言、虚线空箱、邮戳角标与时光信箱矢量 | 收件箱信封卡、投递箱槽位、空状态引导卡 |
| **L3 · 浮光磨砂功能卡** | `.tt-card-glass` / `TidetraceCards.glass(...)` | 0.5px 暖光描边、微透雾面、内置防窄屏溢出与事实行网格 | 档案设置卡、统计卡、次级阅读卡、未来云端/配额卡 |
| **L4 · 速览与决策浮卡** | `.tt-card-sheet` / `TidetraceCards.sheet(...)` | 高对比浮层、星芒分隔线、独立滚动区 + 固定操作底栏 | 星图 `peek` 速览卡、竹蜻蜓提案审批卡、归位与确认弹窗 |

---

## 二、纯原生 SVG 矢量素材库（`TidetraceVectors`）

全部采用 `document.createElementNS` 生成内联 `<svg>`，通过 `currentColor` 自动跟随四套天幕主题（`a`/`b`/`c`/`d`）换色：

- **L1 相纸类**：`washiTape()`（锯齿和纸胶带）、`photoCorner(cls)`（相册护角）、`starMark()`（精选星芒）、`filmSprocket()`（胶片齿孔）
- **L2 信笺类**：`mailbox()`（拱顶时光信箱）、`waxSeal()`（火漆封蜡印章）、`postmark()`（波浪圆形邮戳）、`flightPath()`（纸飞机投递轨迹）
- **L3 功能类**：`constellationCorner()`（星轨角花）、`emptyBook()`（空白手账本）、`storageBadge('local' | 'cloud')`（本机/云端微徽章）
- **L4 浮层类**：`starDivider()`（星芒细分隔线）、`botStamp()`（竹蜻蜓小印章）

---

## 三、标准调用示例

```js
// 1. 新建一张 L2 空状态引导卡（自带时光信箱矢量与防溢出虚线框）
const emptyCard = TidetraceCards.mail({
  empty: true,
  icon: 'mailbox',
  title: '收件箱清空了',
  body: '所有瞬间都找到了自己的那一幕，新的「记一笔」会先落在这里。',
  postmark: true
});

// 2. 新建一张 L3 浮光功能卡（带星轨角花与防溢出事实行）
const infoCard = TidetraceCards.glass({
  eyebrow: '06 档案',
  title: '存储状态',
  constellation: true,
  facts: [
    ['存放位置', '此浏览器 IndexedDB'],
    ['最近保存', '刚刚']
  ],
  actions: [exportBtn, importBtn]
});

// 3. 新建一张 L4 决策浮卡（带星芒分隔线与固定底栏）
const decisionCard = TidetraceCards.sheet({
  eyebrow: '竹蜻蜓提案',
  title: '夏夜江边散步',
  meta: '2026-08-15 · 成都',
  body: contentEl,
  footer: [cancelBtn, confirmBtn]
});
```
