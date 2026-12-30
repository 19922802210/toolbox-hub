<!-- 自动生成，请勿手改。来源：design-system/tokens.js，命令：node design-system/scripts/build.js -->

# 设计令牌表

[English](tokens.en.md)

页面和组件只写语义变量（例如 `var(--c-text-2)`），不写色值。改色只改 `design-system/tokens.js`。

## 颜色

| 变量 | 浅色 | 深色 |
|---|---|---|
| `--c-bg-page` | `#F6F4F1` | `#121010` |
| `--c-bg-card` | `#FFFFFF` | `#1C1917` |
| `--c-bg-elevated` | `#FFFFFF` | `#25211E` |
| `--c-bg-sunken` | `#F2EFEB` | `#2A2622` |
| `--c-bg-pressed` | `rgba(30,26,22,0.06)` | `rgba(255,248,240,0.08)` |
| `--c-bg-mask` | `rgba(20,16,12,0.45)` | `rgba(0,0,0,0.62)` |
| `--c-bg-inverse` | `#1E1A16` | `#F3EEE8` |
| `--c-bg-glass` | `rgba(255,255,255,0.82)` | `rgba(32,28,25,0.82)` |
| `--c-text-1` | `#1E1A16` | `#F3EEE8` |
| `--c-text-2` | `#5A524B` | `#BBB1A7` |
| `--c-text-3` | `#776E66` | `#8E847B` |
| `--c-text-4` | `#ADA49A` | `#625A53` |
| `--c-text-inverse` | `#FFFFFF` | `#1E1A16` |
| `--c-text-on-primary` | `#FFFFFF` | `#FFFFFF` |
| `--c-border` | `#ECE7E1` | `#2F2B27` |
| `--c-border-strong` | `#DAD3CB` | `#423C37` |
| `--c-divider` | `rgba(30,26,22,0.07)` | `rgba(255,248,240,0.07)` |
| `--c-primary` | `#F2620D` | `#F56A16` |
| `--c-primary-pressed` | `#D95406` | `#DC5A0B` |
| `--c-primary-vivid` | `#FF7A24` | `#FF8A3D` |
| `--c-primary-text` | `#BA4603` | `#FF9C57` |
| `--c-primary-soft` | `#FFF1E7` | `#33231A` |
| `--c-primary-soft-2` | `#FFE2CC` | `#4A2E1C` |
| `--c-primary-ring` | `rgba(242,98,13,0.24)` | `rgba(255,138,61,0.32)` |
| `--c-success` | `#1F9D5B` | `#3FCB82` |
| `--c-success-soft` | `#E6F6EC` | `#17301F` |
| `--c-success-text` | `#167A46` | `#5ED898` |
| `--c-warning` | `#E09B00` | `#F2B53A` |
| `--c-warning-soft` | `#FFF5D9` | `#33290F` |
| `--c-warning-text` | `#8C6000` | `#F5C462` |
| `--c-danger` | `#E2383E` | `#F2555A` |
| `--c-danger-soft` | `#FDECEC` | `#3A1D1E` |
| `--c-danger-text` | `#BC2328` | `#FF8589` |
| `--c-info` | `#2F7BF5` | `#5A9BFF` |
| `--c-info-soft` | `#EAF2FF` | `#18253D` |
| `--c-info-text` | `#1E5FCB` | `#86B5FF` |
| `--c-code-bg` | `#221E1B` | `#0C0A09` |
| `--c-code-text` | `#F3ECE4` | `#E9E0D6` |
| `--c-skeleton-base` | `#EFEBE6` | `#26221F` |
| `--c-skeleton-shine` | `#F8F5F2` | `#322D29` |
| `--c-accent-orange` | `#FF7A24` | `#FF8A3D` |
| `--c-accent-orange-soft` | `#FFF0E5` | `#35241A` |
| `--c-accent-amber` | `#E7A008` | `#F4B93E` |
| `--c-accent-amber-soft` | `#FFF6DA` | `#33290F` |
| `--c-accent-green` | `#22A06B` | `#43C98A` |
| `--c-accent-green-soft` | `#E5F6EE` | `#163023` |
| `--c-accent-teal` | `#0E9F92` | `#2CC5B6` |
| `--c-accent-teal-soft` | `#E1F6F3` | `#112E2B` |
| `--c-accent-blue` | `#3370F5` | `#6B9BFF` |
| `--c-accent-blue-soft` | `#E9F0FF` | `#18233D` |
| `--c-accent-violet` | `#7C5CF0` | `#A08BFF` |
| `--c-accent-violet-soft` | `#F0ECFF` | `#262040` |
| `--c-accent-pink` | `#E54B8C` | `#FF7EB3` |
| `--c-accent-pink-soft` | `#FDEBF3` | `#3A1C2A` |
| `--c-accent-slate` | `#5F6B7A` | `#9AA6B6` |
| `--c-accent-slate-soft` | `#EEF1F4` | `#232830` |

## 渐变与阴影

| 变量 | 浅色 | 深色 |
|---|---|---|
| `--g-brand` | `linear-gradient(135deg, #FF9548 0%, #F66A12 52%, #E5560A 100%)` | `linear-gradient(135deg, #FF8E42 0%, #EE6312 55%, #D2500B 100%)` |
| `--g-glow` | `linear-gradient(180deg, #FFEBDC 0%, rgba(255,235,220,0.55) 42%, rgba(246,244,241,0) 100%)` | `linear-gradient(180deg, rgba(255,122,36,0.20) 0%, rgba(255,122,36,0.06) 45%, rgba(18,16,16,0) 100%)` |
| `--g-shade` | `linear-gradient(135deg, rgba(255,255,255,0.16) 0%, rgba(0,0,0,0.14) 100%)` | `linear-gradient(135deg, rgba(255,255,255,0.04) 0%, rgba(0,0,0,0.42) 100%)` |
| `--g-shimmer` | `linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.65) 50%, rgba(255,255,255,0) 100%)` | `linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.06) 50%, rgba(255,255,255,0) 100%)` |
| `--shadow-xs` | `0 1px 2px rgba(48,30,14,0.05)` | `0 1px 2px rgba(0,0,0,0.4)` |
| `--shadow-sm` | `0 1px 3px rgba(48,30,14,0.06), 0 1px 2px rgba(48,30,14,0.04)` | `0 1px 3px rgba(0,0,0,0.45)` |
| `--shadow-md` | `0 6px 16px -4px rgba(48,30,14,0.08), 0 2px 6px -2px rgba(48,30,14,0.05)` | `0 6px 16px -4px rgba(0,0,0,0.55)` |
| `--shadow-lg` | `0 16px 32px -8px rgba(48,30,14,0.12), 0 4px 10px -4px rgba(48,30,14,0.06)` | `0 16px 32px -8px rgba(0,0,0,0.6)` |
| `--shadow-xl` | `0 28px 56px -14px rgba(48,30,14,0.20)` | `0 28px 56px -14px rgba(0,0,0,0.7)` |
| `--shadow-primary` | `0 8px 20px -6px rgba(242,98,13,0.45)` | `0 8px 22px -8px rgba(245,106,22,0.55)` |
| `--shadow-edge` | `inset 0 0 0 1px rgba(30,26,22,0.04)` | `inset 0 1px 0 rgba(255,248,240,0.05)` |

## 间距（4px 栅格）

| 变量 | 值 |
|---|---|
| `--sp-0` | 0 |
| `--sp-1` | 4px |
| `--sp-2` | 8px |
| `--sp-3` | 12px |
| `--sp-4` | 16px |
| `--sp-5` | 20px |
| `--sp-6` | 24px |
| `--sp-7` | 28px |
| `--sp-8` | 32px |
| `--sp-10` | 40px |
| `--sp-12` | 48px |
| `--sp-14` | 56px |
| `--sp-16` | 64px |
| `--sp-20` | 80px |
| `--sp-0_5` | 2px |
| `--sp-1_5` | 6px |
| `--sp-2_5` | 10px |
| `--sp-3_5` | 14px |

## 圆角

| 变量 | 值 | 用途 |
|---|---|---|
| `--r-xs` | 4px | 徽标、小标签 |
| `--r-sm` | 8px | 输入框内小块、代码 |
| `--r-md` | 12px | 按钮、输入框、小卡片 |
| `--r-lg` | 16px | 卡片 |
| `--r-xl` | 20px | 大卡片、宫格容器 |
| `--r-2xl` | 24px | 头图卡、浮动 tabBar |
| `--r-3xl` | 32px | 底部面板上沿 |
| `--r-full` | 999px | 胶囊、头像、圆点 |

## 字号

| 变量 | 字号 / 行高 |
|---|---|
| `--fs-micro` / `--lh-micro` | 10px / 14px |
| `--fs-caption` / `--lh-caption` | 12px / 16px |
| `--fs-footnote` / `--lh-footnote` | 13px / 18px |
| `--fs-sub` / `--lh-sub` | 14px / 20px |
| `--fs-body` / `--lh-body` | 15px / 22px |
| `--fs-callout` / `--lh-callout` | 16px / 24px |
| `--fs-title3` / `--lh-title3` | 17px / 24px |
| `--fs-title2` / `--lh-title2` | 20px / 28px |
| `--fs-title1` / `--lh-title1` | 24px / 32px |
| `--fs-display` / `--lh-display` | 30px / 38px |
| `--fs-hero` / `--lh-hero` | 36px / 44px |

## 动效

| 变量 | 值 |
|---|---|
| `--dur-instant` | 90ms |
| `--dur-fast` | 160ms |
| `--dur-base` | 240ms |
| `--dur-slow` | 360ms |
| `--dur-slower` | 520ms |
| `--ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` |
| `--ease-out` | `cubic-bezier(0.16, 1, 0.3, 1)` |
| `--ease-in` | `cubic-bezier(0.4, 0, 1, 1)` |
| `--ease-spring` | `cubic-bezier(0.34, 1.56, 0.64, 1)` |

## 层级

| 变量 | 值 |
|---|---|
| `--z-base` | 1 |
| `--z-sticky` | 100 |
| `--z-navbar` | 300 |
| `--z-tabbar` | 500 |
| `--z-fab` | 600 |
| `--z-overlay` | 900 |
| `--z-sheet` | 1000 |
| `--z-toast` | 1100 |

## 布局

| 变量 | 值 |
|---|---|
| `--page-x` | 16px |
| `--content-max` | 680px |
| `--navbar-h` | 44px |
| `--tabbar-h` | 56px |
| `--tabbar-gap` | 10px |
| `--tap-min` | 44px |
| `--tabbar-space`（仅小程序） | tabBar 高 + 上下间距 + 底部安全区 |

## 旧变量别名（仅小程序）

兼容 dinglaoban-toolbox 系列项目的变量名，旧页面不改代码也能用上新色板。

| 旧变量 | 指向 |
|---|---|
| `--bg` | `var(--c-bg-page)` |
| `--bg-2` | `var(--c-bg-sunken)` |
| `--card` | `var(--c-bg-card)` |
| `--text` | `var(--c-text-1)` |
| `--text-2` | `var(--c-text-2)` |
| `--text-3` | `var(--c-text-3)` |
| `--primary` | `var(--c-primary)` |
| `--primary-2` | `var(--c-primary-pressed)` |
| `--primary-soft` | `var(--c-primary-soft)` |
| `--on-primary` | `var(--c-text-on-primary)` |
| `--border` | `var(--c-border)` |
| `--danger` | `var(--c-danger)` |
| `--success` | `var(--c-success)` |
| `--warn` | `var(--c-warning)` |
| `--mask` | `var(--c-bg-mask)` |
| `--shadow` | `var(--shadow-md)` |
| `--shadow-lg` | `var(--shadow-lg)` |
| `--code-bg` | `var(--c-code-bg)` |
| `--code-text` | `var(--c-code-text)` |
| `--bubble-user` | `var(--c-primary)` |
| `--bubble-ai` | `var(--c-bg-card)` |

## 对比度报告

按 WCAG 2.1 相对亮度公式计算，半透明色先叠到底色上。构建时不达标直接报错。

| 前景 | 背景 | 主题 | 对比度 | 门槛 | 结果 | 说明 |
|---|---|---|---|---|---|---|
| `text-1` | `bg-page` | 浅色 | 15.75 | 7 | 通过 | 正文 AAA |
| `text-1` | `bg-page` | 深色 | 16.44 | 7 | 通过 | 正文 AAA |
| `text-1` | `bg-card` | 浅色 | 17.29 | 7 | 通过 | 正文 AAA |
| `text-1` | `bg-card` | 深色 | 15.16 | 7 | 通过 | 正文 AAA |
| `text-2` | `bg-card` | 浅色 | 7.66 | 4.5 | 通过 | 次要文字 AA |
| `text-2` | `bg-card` | 深色 | 8.29 | 4.5 | 通过 | 次要文字 AA |
| `text-2` | `bg-page` | 浅色 | 6.97 | 4.5 | 通过 | 次要文字 AA |
| `text-2` | `bg-page` | 深色 | 8.99 | 4.5 | 通过 | 次要文字 AA |
| `text-3` | `bg-card` | 浅色 | 4.99 | 4.5 | 通过 | 辅助文字 AA |
| `text-3` | `bg-card` | 深色 | 4.78 | 4.5 | 通过 | 辅助文字 AA |
| `text-3` | `bg-page` | 浅色 | 4.55 | 4.2 | 通过 | 辅助文字（页面底，略放宽，仅用于 ≥13px） |
| `text-3` | `bg-page` | 深色 | 5.18 | 4.2 | 通过 | 辅助文字（页面底，略放宽，仅用于 ≥13px） |
| `primary-text` | `bg-card` | 浅色 | 5.30 | 4.5 | 通过 | 橙色文字 AA |
| `primary-text` | `bg-card` | 深色 | 8.45 | 4.5 | 通过 | 橙色文字 AA |
| `primary-text` | `bg-page` | 浅色 | 4.82 | 4.3 | 通过 | 橙色文字（页面底） |
| `primary-text` | `bg-page` | 深色 | 9.16 | 4.3 | 通过 | 橙色文字（页面底） |
| `primary-text` | `primary-soft` | 浅色 | 4.79 | 4.5 | 通过 | 浅橙底上的橙字 AA |
| `primary-text` | `primary-soft` | 深色 | 7.27 | 4.5 | 通过 | 浅橙底上的橙字 AA |
| `text-on-primary` | `primary` | 浅色 | 3.22 | 3 | 通过 | 主按钮白字：达到界面元素 / 大号文字的 3:1，未达正文 4.5:1（取舍见 docs/DECISIONS.md D-02） |
| `text-on-primary` | `primary` | 深色 | 3.02 | 3 | 通过 | 主按钮白字：达到界面元素 / 大号文字的 3:1，未达正文 4.5:1（取舍见 docs/DECISIONS.md D-02） |
| `success-text` | `success-soft` | 浅色 | 4.80 | 4.5 | 通过 | 成功标签 AA |
| `success-text` | `success-soft` | 深色 | 7.95 | 4.5 | 通过 | 成功标签 AA |
| `warning-text` | `warning-soft` | 浅色 | 5.10 | 4.5 | 通过 | 警告标签 AA |
| `warning-text` | `warning-soft` | 深色 | 8.84 | 4.5 | 通过 | 警告标签 AA |
| `danger-text` | `danger-soft` | 浅色 | 5.39 | 4.5 | 通过 | 错误标签 AA |
| `danger-text` | `danger-soft` | 深色 | 6.53 | 4.5 | 通过 | 错误标签 AA |
| `info-text` | `info-soft` | 浅色 | 5.25 | 4.5 | 通过 | 信息标签 AA |
| `info-text` | `info-soft` | 深色 | 7.34 | 4.5 | 通过 | 信息标签 AA |
| `danger` | `bg-card` | 浅色 | 4.31 | 3 | 通过 | 危险图标 / 描边 |
| `danger` | `bg-card` | 深色 | 5.18 | 3 | 通过 | 危险图标 / 描边 |
| `text-on-primary` | `danger` | 浅色 | 4.31 | 3 | 通过 | 危险按钮白字（同主按钮标准） |
| `text-on-primary` | `danger` | 深色 | 3.37 | 3 | 通过 | 危险按钮白字（同主按钮标准） |
| `text-inverse` | `bg-inverse` | 浅色 | 17.29 | 7 | 通过 | toast 文字 |
| `text-inverse` | `bg-inverse` | 深色 | 14.99 | 7 | 通过 | toast 文字 |
| `code-text` | `code-bg` | 浅色 | 14.12 | 7 | 通过 | 代码块文字 AAA |
| `code-text` | `code-bg` | 深色 | 15.14 | 7 | 通过 | 代码块文字 AAA |

## 图标

共 230 个，来自 Phosphor Icons 2.1.1（MIT）。无后缀为线性，`-fill` 为实心（选中态），`-duo` 为双色（模块宫格）。

`home` `home-fill` `apps` `apps-fill` `chart` `chart-fill` `assistant` `assistant-fill` `user` `user-fill` `chat` `chat-fill` `briefcase` `briefcase-fill` `image-fill` `toolbox-fill` `chevron-right` `chevron-left` `chevron-down` `chevron-up` `arrow-right` `arrow-left` `arrow-up-right` `arrow-up` `arrow-down` `plus` `minus` `close` `check` `more` `more-vertical` `search` `filter` `sort` `edit` `trash` `copy` `share` `download` `upload` `refresh` `sync` `external` `link` `send` `send-fill` `stop` `stop-fill` `play` `pause` `list` `list-checks` `info` `info-fill` `warning` `warning-fill` `warning-circle` `check-circle` `check-circle-fill` `x-circle` `x-circle-fill` `question` `bell` `bell-fill` `wifi-off` `cloud-off` `cloud` `lock` `unlock` `eye` `eye-off` `shield` `key` `calendar` `calendar-check` `clock` `alarm` `timer` `hourglass` `star` `star-fill` `heart` `heart-fill` `bookmark` `bookmark-fill` `tag` `flag` `target` `rocket` `lightning` `lightning-fill` `fire` `wallet` `coins` `yuan` `receipt` `invoice` `bank` `credit-card` `bag` `store` `package` `truck` `cart` `users` `user-plus` `user-circle` `contacts` `phone` `mail` `chat-text` `robot` `magic-wand` `lightbulb` `megaphone` `buildings` `building` `map-pin` `globe` `trend-up` `trend-down` `chart-line` `chart-pie` `presentation` `file` `file-text` `files` `folder` `folder-open` `clipboard` `note` `notebook` `book` `article` `newspaper` `printer` `file-xls` `inbox` `archive` `database` `cloud-upload` `export` `qr-code` `scan` `camera` `image` `images` `toolbox` `wrench` `calculator` `code` `terminal` `cpu` `plug` `gear` `sliders` `palette` `moon` `sun` `monitor` `translate` `keyboard` `microphone` `gift` `medal` `crown` `confetti` `smiley` `smiley-sad` `coffee` `hand-wave` `sun-horizon` `moon-stars` `sign-out` `fingerprint` `kanban` `check-square` `square` `circle` `ghost` `compass` `device-mobile` `stack` `squares-plus` `home-duo` `chart-duo` `wallet-duo` `users-duo` `calendar-duo` `note-duo` `robot-duo` `toolbox-duo` `package-duo` `receipt-duo` `store-duo` `file-duo` `folder-duo` `target-duo` `bell-duo` `gear-duo` `chat-duo` `sparkle-duo` `megaphone-duo` `book-duo` `briefcase-duo` `contacts-duo` `clipboard-duo` `kanban-duo` `shield-duo` `lightbulb-duo` `calculator-duo` `image-duo` `database-duo` `lightning-duo` `buildings-duo` `truck-duo` `coins-duo` `sparkle` `sparkle-fill` `image-plus` `menu` `doc` `alert` `settings` `wand` `backup` `qr` `ruler` `type` `text`
