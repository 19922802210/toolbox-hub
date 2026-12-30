/**
 * 丁老板数字中枢 · 设计令牌（唯一来源）
 *
 * 改这里，然后运行 `node design-system/scripts/build.js` 生成网页与小程序两套产物（见该脚本文件头）。
 *
 * 命名约定：
 *   --c-*   颜色（语义名，不写色相名，换肤时页面代码不用改）
 *   --g-*   渐变；--shadow-*  阴影
 *   --sp-*  间距，4px 栅格
 *   --r-*   圆角
 *   --fs-* / --lh-* / --fw-*  字号、行高、字重
 *   --dur-* / --ease-*  动效；--z-*  层级
 *
 * 单位统一用 px：小程序的 rpx 会随屏幕宽度放大，在 iPad / PC 微信上字和间距会变得过大；
 * 大屏适配靠内容限宽居中（见 docs/DECISIONS.md D-03）。
 */

/** 品牌橙色阶（浅色主题取值）。500 是品牌色，600 是主按钮底色，700 用于白底上的橙色文字。 */
const orange = {
  50: '#FFF6EF',
  100: '#FFEADB',
  200: '#FFD3B5',
  300: '#FFB585',
  400: '#FF944F',
  500: '#FF7A24',
  600: '#F2620D',
  700: '#C64D05',
  800: '#9C3D08',
  900: '#73300D'
};

/** 暖灰色阶（浅色）。带一点暖调，和橙色放在一起不发冷。 */
const warm = {
  0: '#FFFFFF',
  25: '#FBFAF8',
  50: '#F7F5F2',
  100: '#F1EEEA',
  150: '#EAE6E1',
  200: '#E2DDD6',
  300: '#CFC8BF',
  400: '#ACA399',
  500: '#857C73',
  600: '#6E655D',
  700: '#544C45',
  800: '#3A342F',
  900: '#1E1A16'
};

/**
 * 语义颜色。每个令牌给出 [浅色, 深色]。
 * 页面和组件只用这些语义名，不直接用上面的色阶。
 */
const color = {
  // 背景与表面
  'bg-page': ['#F6F4F1', '#121010'],
  'bg-card': ['#FFFFFF', '#1C1917'],
  'bg-elevated': ['#FFFFFF', '#25211E'], // 弹层、底部面板、浮动 tabBar
  'bg-sunken': ['#F2EFEB', '#2A2622'], // 卡片里的输入框、次级块
  'bg-pressed': ['rgba(30,26,22,0.06)', 'rgba(255,248,240,0.08)'], // 按压态叠加
  'bg-mask': ['rgba(20,16,12,0.45)', 'rgba(0,0,0,0.62)'],
  'bg-inverse': ['#1E1A16', '#F3EEE8'], // toast 等反色块
  'bg-glass': ['rgba(255,255,255,0.82)', 'rgba(32,28,25,0.82)'], // 半透明毛玻璃

  // 文字
  'text-1': ['#1E1A16', '#F3EEE8'], // 标题、正文
  'text-2': ['#5A524B', '#BBB1A7'], // 次要说明
  'text-3': ['#776E66', '#8E847B'], // 辅助、时间戳（≥4.5:1）
  'text-4': ['#ADA49A', '#625A53'], // 占位符、禁用（仅装饰性，不承载信息）
  'text-inverse': ['#FFFFFF', '#1E1A16'],
  'text-on-primary': ['#FFFFFF', '#FFFFFF'],

  // 线
  border: ['#ECE7E1', '#2F2B27'],
  'border-strong': ['#DAD3CB', '#423C37'],
  divider: ['rgba(30,26,22,0.07)', 'rgba(255,248,240,0.07)'],

  // 品牌
  primary: ['#F2620D', '#F56A16'], // 主按钮、选中态填充
  'primary-pressed': ['#D95406', '#DC5A0B'],
  'primary-vivid': ['#FF7A24', '#FF8A3D'], // 图标、进度、强调点缀
  'primary-text': ['#BA4603', '#FF9C57'], // 白底 / 深底上的橙色文字（≥4.5:1）
  'primary-soft': ['#FFF1E7', '#33231A'], // 浅橙底（选中 chip、图标底）
  'primary-soft-2': ['#FFE2CC', '#4A2E1C'], // 更深一级的浅橙（描边、进度轨道）
  'primary-ring': ['rgba(242,98,13,0.24)', 'rgba(255,138,61,0.32)'], // 聚焦光环

  // 状态
  success: ['#1F9D5B', '#3FCB82'],
  'success-soft': ['#E6F6EC', '#17301F'],
  'success-text': ['#167A46', '#5ED898'],
  warning: ['#E09B00', '#F2B53A'],
  'warning-soft': ['#FFF5D9', '#33290F'],
  'warning-text': ['#8C6000', '#F5C462'],
  danger: ['#E2383E', '#F2555A'],
  'danger-soft': ['#FDECEC', '#3A1D1E'],
  'danger-text': ['#BC2328', '#FF8589'],
  info: ['#2F7BF5', '#5A9BFF'],
  'info-soft': ['#EAF2FF', '#18253D'],
  'info-text': ['#1E5FCB', '#86B5FF'],

  // 代码块（浅色主题下也用深底，和终端、编辑器一致）
  'code-bg': ['#221E1B', '#0C0A09'],
  'code-text': ['#F3ECE4', '#E9E0D6'],

  // 骨架屏
  'skeleton-base': ['#EFEBE6', '#26221F'],
  'skeleton-shine': ['#F8F5F2', '#322D29'],

  // 模块点缀色（图标底、图表）。前景 / 浅底。
  'accent-orange': ['#FF7A24', '#FF8A3D'],
  'accent-orange-soft': ['#FFF0E5', '#35241A'],
  'accent-amber': ['#E7A008', '#F4B93E'],
  'accent-amber-soft': ['#FFF6DA', '#33290F'],
  'accent-green': ['#22A06B', '#43C98A'],
  'accent-green-soft': ['#E5F6EE', '#163023'],
  'accent-teal': ['#0E9F92', '#2CC5B6'],
  'accent-teal-soft': ['#E1F6F3', '#112E2B'],
  'accent-blue': ['#3370F5', '#6B9BFF'],
  'accent-blue-soft': ['#E9F0FF', '#18233D'],
  'accent-violet': ['#7C5CF0', '#A08BFF'],
  'accent-violet-soft': ['#F0ECFF', '#262040'],
  'accent-pink': ['#E54B8C', '#FF7EB3'],
  'accent-pink-soft': ['#FDEBF3', '#3A1C2A'],
  'accent-slate': ['#5F6B7A', '#9AA6B6'],
  'accent-slate-soft': ['#EEF1F4', '#232830']
};

/** 渐变（不是颜色，单独输出）。[浅色, 深色] */
const gradient = {
  // 品牌主渐变：首页头图、主按钮强调态
  brand: [
    'linear-gradient(135deg, #FF9548 0%, #F66A12 52%, #E5560A 100%)',
    'linear-gradient(135deg, #FF8E42 0%, #EE6312 55%, #D2500B 100%)'
  ],
  // 页面顶部的暖色光晕
  glow: [
    'linear-gradient(180deg, #FFEBDC 0%, rgba(255,235,220,0.55) 42%, rgba(246,244,241,0) 100%)',
    'linear-gradient(180deg, rgba(255,122,36,0.20) 0%, rgba(255,122,36,0.06) 45%, rgba(18,16,16,0) 100%)'
  ],
  // 彩色头图上的明暗叠层：叠在 --c-accent-* 上，深色主题压得更暗，保证白字可读
  shade: [
    'linear-gradient(135deg, rgba(255,255,255,0.16) 0%, rgba(0,0,0,0.14) 100%)',
    'linear-gradient(135deg, rgba(255,255,255,0.04) 0%, rgba(0,0,0,0.42) 100%)'
  ],
  // 骨架屏流光
  shimmer: [
    'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.65) 50%, rgba(255,255,255,0) 100%)',
    'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.06) 50%, rgba(255,255,255,0) 100%)'
  ]
};

/** 阴影。浅色用暖棕色投影；深色以描边高光为主，投影更深更短。 */
const shadow = {
  xs: ['0 1px 2px rgba(48,30,14,0.05)', '0 1px 2px rgba(0,0,0,0.4)'],
  sm: ['0 1px 3px rgba(48,30,14,0.06), 0 1px 2px rgba(48,30,14,0.04)', '0 1px 3px rgba(0,0,0,0.45)'],
  md: ['0 6px 16px -4px rgba(48,30,14,0.08), 0 2px 6px -2px rgba(48,30,14,0.05)', '0 6px 16px -4px rgba(0,0,0,0.55)'],
  lg: ['0 16px 32px -8px rgba(48,30,14,0.12), 0 4px 10px -4px rgba(48,30,14,0.06)', '0 16px 32px -8px rgba(0,0,0,0.6)'],
  xl: ['0 28px 56px -14px rgba(48,30,14,0.20)', '0 28px 56px -14px rgba(0,0,0,0.7)'],
  primary: ['0 8px 20px -6px rgba(242,98,13,0.45)', '0 8px 22px -8px rgba(245,106,22,0.55)'],
  // 顶部高光描边，给深色卡片一点层次
  edge: ['inset 0 0 0 1px rgba(30,26,22,0.04)', 'inset 0 1px 0 rgba(255,248,240,0.05)']
};

/** 间距：4px 栅格。键是倍数。 */
const space = {
  0: 0,
  0.5: 2,
  1: 4,
  1.5: 6,
  2: 8,
  2.5: 10,
  3: 12,
  3.5: 14,
  4: 16,
  5: 20,
  6: 24,
  7: 28,
  8: 32,
  10: 40,
  12: 48,
  14: 56,
  16: 64,
  20: 80
};

/** 圆角 */
const radius = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, '2xl': 24, '3xl': 32, full: 999 };
const radiusUsage = {
  xs: '徽标、小标签',
  sm: '输入框内小块、代码',
  md: '按钮、输入框、小卡片',
  lg: '卡片',
  xl: '大卡片、宫格容器',
  '2xl': '头图卡、浮动 tabBar',
  '3xl': '底部面板上沿',
  full: '胶囊、头像、圆点'
};
// 英文令牌表 docs/tokens.en.md 用
const radiusUsageEn = {
  xs: 'Badges, small tags',
  sm: 'Small blocks inside inputs, code',
  md: 'Buttons, inputs, small cards',
  lg: 'Cards',
  xl: 'Large cards, grid containers',
  '2xl': 'Hero card, floating tab bar',
  '3xl': 'Top edge of bottom sheets',
  full: 'Pills, avatars, dots'
};

/** 字体族 */
const font = {
  sans: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Helvetica Neue", "Microsoft YaHei", "Noto Sans SC", sans-serif',
  // 数字：iOS 自带 DIN Alternate，安卓回落到 Roboto，配合 tabular-nums 让数字等宽对齐
  num: '"DIN Alternate", "Bahnschrift", "SF Pro Display", -apple-system, "Roboto", "Helvetica Neue", sans-serif',
  mono: '"SF Mono", Menlo, Consolas, "Roboto Mono", "Noto Sans Mono", monospace'
};

/** 字号阶梯 [字号, 行高]，单位 px */
const type = {
  micro: [10, 14],
  caption: [12, 16],
  footnote: [13, 18],
  sub: [14, 20],
  body: [15, 22],
  callout: [16, 24],
  title3: [17, 24],
  title2: [20, 28],
  title1: [24, 32],
  display: [30, 38],
  hero: [36, 44]
};

const weight = { regular: 400, medium: 500, semibold: 600, bold: 700 };

/** 动效：时长与曲线 */
const motion = {
  duration: { instant: 90, fast: 160, base: 240, slow: 360, slower: 520 },
  easing: {
    standard: 'cubic-bezier(0.2, 0, 0, 1)', // 常规过渡
    out: 'cubic-bezier(0.16, 1, 0.3, 1)', // 进入：快起慢收
    in: 'cubic-bezier(0.4, 0, 1, 1)', // 离开
    spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)' // 轻微回弹（图标、徽标）
  }
};

/** 层级 */
const zIndex = { base: 1, sticky: 100, navbar: 300, tabbar: 500, fab: 600, overlay: 900, sheet: 1000, toast: 1100 };

/** 布局 */
const layout = {
  'page-x': 16, // 页面左右留白
  'content-max': 680, // 大屏内容限宽
  'navbar-h': 44, // 导航栏内容高度（不含状态栏）
  'tabbar-h': 56, // 自定义 tabBar 内容高度（不含安全区）
  'tabbar-gap': 10, // 浮动 tabBar 与底部安全区的间距
  'tap-min': 44 // 最小可点区域（Apple HIG / 无障碍）
};

/**
 * 旧变量别名：兼容 dinglaoban-toolbox / cloudbase-miniapp-ai-starter 的变量名，
 * 主建设分支如果沿用这些名字，换成本设计系统时页面代码不用改。
 */
const legacyAlias = {
  '--bg': 'var(--c-bg-page)',
  '--bg-2': 'var(--c-bg-sunken)',
  '--card': 'var(--c-bg-card)',
  '--text': 'var(--c-text-1)',
  '--text-2': 'var(--c-text-2)',
  '--text-3': 'var(--c-text-3)',
  '--primary': 'var(--c-primary)',
  '--primary-2': 'var(--c-primary-pressed)',
  '--primary-soft': 'var(--c-primary-soft)',
  '--on-primary': 'var(--c-text-on-primary)',
  '--border': 'var(--c-border)',
  '--danger': 'var(--c-danger)',
  '--success': 'var(--c-success)',
  '--warn': 'var(--c-warning)',
  '--mask': 'var(--c-bg-mask)',
  '--shadow': 'var(--shadow-md)',
  '--shadow-lg': 'var(--shadow-lg)',
  '--code-bg': 'var(--c-code-bg)',
  '--code-text': 'var(--c-code-text)',
  '--bubble-user': 'var(--c-primary)',
  '--bubble-ai': 'var(--c-bg-card)'
};

/**
 * 对比度门槛：构建时逐项校验，不达标直接报错。
 * [前景, 背景, 最低对比度, 说明, 英文说明]
 */
const contrastRules = [
  ['text-1', 'bg-page', 7, '正文 AAA', 'Body text AAA'],
  ['text-1', 'bg-card', 7, '正文 AAA', 'Body text AAA'],
  ['text-2', 'bg-card', 4.5, '次要文字 AA', 'Secondary text AA'],
  ['text-2', 'bg-page', 4.5, '次要文字 AA', 'Secondary text AA'],
  ['text-3', 'bg-card', 4.5, '辅助文字 AA', 'Caption text AA'],
  [
    'text-3',
    'bg-page',
    4.2,
    '辅助文字（页面底，略放宽，仅用于 ≥13px）',
    'Caption text on the page background (slightly relaxed, ≥13px only)'
  ],
  ['primary-text', 'bg-card', 4.5, '橙色文字 AA', 'Orange text AA'],
  ['primary-text', 'bg-page', 4.3, '橙色文字（页面底）', 'Orange text on the page background'],
  ['primary-text', 'primary-soft', 4.5, '浅橙底上的橙字 AA', 'Orange text on light orange AA'],
  [
    'text-on-primary',
    'primary',
    3,
    '主按钮白字：达到界面元素 / 大号文字的 3:1，未达正文 4.5:1（取舍见 docs/DECISIONS.md D-02）',
    'White text on the primary button: meets 3:1 for UI components and large text, not the 4.5:1 body bar (trade-off in docs/DECISIONS.en.md D-02)'
  ],
  ['success-text', 'success-soft', 4.5, '成功标签 AA', 'Success tag AA'],
  ['warning-text', 'warning-soft', 4.5, '警告标签 AA', 'Warning tag AA'],
  ['danger-text', 'danger-soft', 4.5, '错误标签 AA', 'Error tag AA'],
  ['info-text', 'info-soft', 4.5, '信息标签 AA', 'Info tag AA'],
  ['danger', 'bg-card', 3, '危险图标 / 描边', 'Danger icons / borders'],
  [
    'text-on-primary',
    'danger',
    3,
    '危险按钮白字（同主按钮标准）',
    'White text on danger buttons (same bar as the primary button)'
  ],
  ['text-inverse', 'bg-inverse', 7, 'toast 文字', 'Toast text'],
  ['code-text', 'code-bg', 7, '代码块文字 AAA', 'Code block text AAA']
];

module.exports = {
  orange,
  warm,
  color,
  gradient,
  shadow,
  space,
  radius,
  radiusUsage,
  radiusUsageEn,
  font,
  type,
  weight,
  motion,
  zIndex,
  layout,
  legacyAlias,
  contrastRules
};
