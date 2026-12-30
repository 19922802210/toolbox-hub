// 示例小程序的页面文案（中文 / English）。组件自带的「确定 / 取消 / 重试」等在 utils/dl-ui.js 里，切语言时一起切。
// Page strings for the demo app (Chinese / English). Built-in component labels live in utils/dl-ui.js and switch together.
// 两种语言的 key 必须一一对应（test/miniprogram.test.js 会检查）；{name} 这类占位符用 fmt() 替换。

const STRINGS = {
  zh: {
    common: {
      boss: '张三',
      bossInitial: '张',
      company: '示例公司',
      current: '（当前）',
      gotIt: '知道了',
      cancelled: '已取消',
      demoTitle: '演示模式',
      demoContent: '这是设计系统的示例小程序：所有数据都是本地示例，不调用云开发，也不会保存到任何服务器。',
      shareTitle: '工具箱中枢设计系统 · 小程序示例',
      starred: '已收藏',
      unstarred: '已取消收藏',
      star: '收藏',
      saved: '已保存到本机'
    },
    overview: {
      navTitle: '总览',
      hello: '{greeting}，{name}',
      night: '夜深了',
      morning: '早上好',
      noon: '中午好',
      afternoon: '下午好',
      evening: '晚上好',
      date: '{month}月{day}日 星期{week}',
      weekdays: ['日', '一', '二', '三', '四', '五', '六'],
      avatarLabel: '我的',
      bannerAction: '说明',
      heroLabel: '本月营收（元）',
      sparkLabel: '近 7 个月营收趋势，总体上升',
      sparkCaption: '近 7 个月',
      modules: '常用功能',
      all: '全部',
      todos: '今日待办',
      todosDesc: '已完成 {done} / {total}',
      seeAll: '查看全部',
      sheetTitle: '全部功能',
      done: '已完成',
      doneToast: '已完成：{title}',
      undoneToast: '已恢复为待办'
    },
    components: {
      navTitle: '组件',
      buttons: '按钮',
      buttonsDesc: '主操作每屏只放一个',
      sizes: ['小', '中', '大'],
      btnPrimary: '新建排班',
      btnSoft: '导出',
      btnSecondary: '取消',
      btnGhost: '更多',
      btnDelete: '删除',
      btnSave: '保存（模拟 1.2 秒）',
      btnSaving: '保存中',
      kpis: '数据卡片',
      kpisDesc: '趋势线由 utils/dl-chart.js 生成，跟随主题换色',
      up: '环比上升',
      down: '环比下降',
      search: '搜索与列表',
      searchDesc: '输入「李」试试',
      searchPlaceholder: '搜索人员或岗位',
      noMatch: '没有找到「{keyword}」',
      noMatchDesc: '换个关键词，或者清空搜索',
      cells: '设置行',
      remind: '提前提醒',
      remindDesc: '交班前 15 分钟',
      rules: '排班规则',
      rulesValue: '连续夜班 ≤ 2',
      route: '巡检路线',
      routeValue: '8 个点位',
      cellsFooter: '开关、箭头、数值都放在右侧，标题保持左对齐。',
      form: '表单',
      onDuty: '值班人',
      onDutyPlaceholder: '例如：张三',
      onDutyHint: '必填，最多 10 个字',
      onDutyError: '请填写值班人（最多 10 个字）',
      area: '区域',
      areas: ['A 区 · 一楼', 'B 区 · 二楼', 'C 区 · 地下车库'],
      save: '保存',
      tags: '标签与徽标',
      tagDefault: '默认',
      tagPrimary: '主色',
      tagDone: '已完成',
      tagPending: '待确认',
      tagUrgent: '紧急',
      tagInfo: '信息',
      primaryToast: '主按钮：每屏只放一个最重要的操作',
      softToast: '浅色按钮：次要但常用的操作',
      secondaryToast: '描边按钮：取消、返回这类中性操作',
      ghostToast: '文字按钮：放在卡片角落的轻操作',
      deleteTitle: '删除这条记录？',
      deleteContent: '删除后无法恢复。',
      deleteOk: '删除',
      deleted: '已删除（演示，不会真的删除）',
      remindOn: '已开启提前提醒',
      remindOff: '已关闭提前提醒',
      submitted: '已保存：{name} · {area}'
    },
    states: {
      navTitle: '状态与反馈',
      states: '三种状态',
      statesDesc: '每个列表都要设计这几种样子；下拉页面可以刷新',
      status: ['加载', '空', '出错', '断网', '正常'],
      emptyTitle: '今天没有待办',
      emptyDesc: '新建一条，或者从排班里导入交接事项',
      emptyAction: '新建待办',
      errorTitle: '待办加载失败',
      errorDesc: '本机存储空间已满。先导出备份，再清理旧照片。',
      feedback: '反馈',
      feedbackDesc: '提示、确认、菜单、面板、遮罩加载',
      btnSuccess: '成功提示',
      btnError: '错误提示',
      btnLoading: '处理中提示',
      btnDanger: '危险确认',
      btnMenu: '操作菜单',
      btnSheet: '底部面板',
      btnOverlay: '遮罩加载',
      sheetTitle: '筛选待办',
      sheetLabel: '状态',
      filters: ['全部', '待办', '已完成'],
      apply: '应用筛选',
      created: '已新建一条待办（演示）',
      retried: '第 {n} 次重试成功',
      refreshed: '已刷新',
      exportFailed: '导出失败：存储空间不足',
      exporting: '正在导出…',
      exported: '导出完成',
      clearTitle: '清空全部巡检记录？',
      clearContent: '清空后无法恢复，建议先导出备份。',
      clearOk: '清空',
      cleared: '已清空（演示，不会真的删除）',
      menuTitle: '这条待办要怎么处理？',
      menuDone: '标记完成',
      menuRemind: '明天提醒我',
      menuShare: '转给李四',
      menuShareDesc: '对方会收到通知（演示）',
      menuDelete: '删除',
      menuDoneToast: '已标记完成',
      menuRemindToast: '明天 09:00 提醒你',
      menuShareToast: '已转给李四',
      menuDeleteToast: '已删除（演示）',
      filtered: '已筛选：{label}',
      syncing: '正在同步…',
      synced: '同步完成'
    },
    mine: {
      navTitle: '我的',
      role: '示例公司 · 管理员',
      demoAccount: '演示账号',
      general: '通用',
      appearance: '外观',
      themeSystem: '跟随系统',
      themeLight: '浅色',
      themeDark: '深色',
      language: '语言',
      languageDesc: '页面文案和组件内置的按钮文字一起切换',
      about: '关于',
      aboutFooter: '这是设计系统的示例小程序，所有数据都在本机，不连云端。',
      aboutRow: '关于设计系统',
      demoRow: '演示模式',
      demoRowDesc: '本示例始终使用示例数据',
      demoRowValue: '已开启',
      reset: '清除本地设置',
      appearanceToast: '外观：{name}',
      languageToast: '语言：中文',
      resetTitle: '清除本地设置？',
      resetContent: '外观和语言恢复默认，不影响其他数据。',
      resetOk: '清除',
      resetDone: '已恢复默认设置'
    },
    chat: {
      navTitle: 'AI 助手',
      newChat: '新对话',
      stopped: '已停止',
      copy: '复制',
      regenerate: '重新生成',
      inputPlaceholder: '问点什么…',
      stop: '停止生成',
      send: '发送',
      prompts: ['写周报', '改通知', '翻译', '起标题'],
      models: ['混元 4 Flash', '混元 4', 'DeepSeek V4.1'],
      emptyInput: '先输入想问的内容',
      stoppedToast: '已停止生成',
      modelTitle: '选择模型（演示）',
      modelSwitched: '已切换到 {name}',
      alreadyNew: '已经是新对话了',
      newTitle: '开始新对话？',
      newContent: '当前对话会被清空（演示数据，不会保存）。'
    },
    detail: {
      features: '能做什么',
      example: '示例说明',
      exampleText:
        '这一页展示「透明导航栏 + 头图」的详情页写法：往上滑，导航栏会变成毛玻璃底并显示标题；底部操作栏避开了 iPhone 的底部横条。',
      share: '分享给同事',
      aboutName: '工具箱中枢设计系统',
      aboutDesc: '一份令牌，网页与小程序两套产物：暖橙主题、深浅双色、4px 间距栅格、统一的三态与动效。',
      aboutFeatures: [
        '设计令牌与对比度自动校验',
        '小程序组件 19 个，接口兼容旧项目',
        '网页组件经典脚本，双击可用',
        'MIT 许可证'
      ]
    }
  },
  en: {
    common: {
      boss: 'Zhang San',
      bossInitial: 'Z',
      company: 'Example Co.',
      current: ' (current)',
      gotIt: 'Got it',
      cancelled: 'Cancelled',
      demoTitle: 'Demo mode',
      demoContent:
        'This is the design system demo app. All data is local sample data: nothing calls CloudBase, and nothing is saved to a server.',
      shareTitle: 'Toolbox Hub Design · Mini program demo',
      starred: 'Starred',
      unstarred: 'Removed from starred',
      star: 'Star',
      saved: 'Saved on this device'
    },
    overview: {
      navTitle: 'Overview',
      hello: '{greeting}, {name}',
      night: 'Working late',
      morning: 'Good morning',
      noon: 'Good afternoon',
      afternoon: 'Good afternoon',
      evening: 'Good evening',
      date: '{week}, {monthName} {day}',
      weekdays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      avatarLabel: 'Me',
      bannerAction: 'About',
      heroLabel: 'Revenue this month (CNY)',
      sparkLabel: 'Revenue over the last 7 months, trending up',
      sparkCaption: 'Last 7 months',
      modules: 'Shortcuts',
      all: 'All',
      todos: 'To-dos today',
      todosDesc: '{done} of {total} done',
      seeAll: 'See all',
      sheetTitle: 'All features',
      done: 'Done',
      doneToast: 'Done: {title}',
      undoneToast: 'Moved back to to-do'
    },
    components: {
      navTitle: 'Components',
      buttons: 'Buttons',
      buttonsDesc: 'One primary action per screen',
      sizes: ['S', 'M', 'L'],
      btnPrimary: 'New shift',
      btnSoft: 'Export',
      btnSecondary: 'Cancel',
      btnGhost: 'More',
      btnDelete: 'Delete',
      btnSave: 'Save (1.2 s demo)',
      btnSaving: 'Saving',
      kpis: 'Data cards',
      kpisDesc: 'Sparklines come from utils/dl-chart.js and follow the theme',
      up: 'Up',
      down: 'Down',
      search: 'Search & list',
      searchDesc: 'Try typing "Li"',
      searchPlaceholder: 'Search people or roles',
      noMatch: 'No match for "{keyword}"',
      noMatchDesc: 'Try another keyword, or clear the search',
      cells: 'Settings rows',
      remind: 'Early reminder',
      remindDesc: '15 min before handover',
      rules: 'Shift rules',
      rulesValue: '≤ 2 nights in a row',
      route: 'Patrol route',
      routeValue: '8 checkpoints',
      cellsFooter: 'Switches, arrows and values go on the right; titles stay left-aligned.',
      form: 'Form',
      onDuty: 'On duty',
      onDutyPlaceholder: 'e.g. Zhang San',
      onDutyHint: 'Required, up to 10 characters',
      onDutyError: 'Enter who is on duty (up to 10 characters)',
      area: 'Zone',
      areas: ['Zone A · 1F', 'Zone B · 2F', 'Zone C · Basement parking'],
      save: 'Save',
      tags: 'Tags & badges',
      tagDefault: 'Default',
      tagPrimary: 'Primary',
      tagDone: 'Done',
      tagPending: 'Pending',
      tagUrgent: 'Urgent',
      tagInfo: 'Info',
      primaryToast: 'Primary: the one most important action on the screen',
      softToast: 'Soft: secondary but frequent actions',
      secondaryToast: 'Outline: neutral actions such as cancel or back',
      ghostToast: 'Text: light actions in the corner of a card',
      deleteTitle: 'Delete this record?',
      deleteContent: "This can't be undone.",
      deleteOk: 'Delete',
      deleted: 'Deleted (demo, nothing was removed)',
      remindOn: 'Early reminder on',
      remindOff: 'Early reminder off',
      submitted: 'Saved: {name} · {area}'
    },
    states: {
      navTitle: 'States & feedback',
      states: 'Three states',
      statesDesc: 'Design every list for these; pull down to refresh',
      status: ['Loading', 'Empty', 'Error', 'Offline', 'Ready'],
      emptyTitle: 'Nothing to do today',
      emptyDesc: 'Add one, or import handover items from shifts',
      emptyAction: 'New to-do',
      errorTitle: "Couldn't load to-dos",
      errorDesc: 'Storage on this device is full. Export a backup, then delete old photos.',
      feedback: 'Feedback',
      feedbackDesc: 'Toasts, confirms, menus, sheets, overlay loading',
      btnSuccess: 'Success toast',
      btnError: 'Error toast',
      btnLoading: 'Loading toast',
      btnDanger: 'Danger confirm',
      btnMenu: 'Action menu',
      btnSheet: 'Bottom sheet',
      btnOverlay: 'Overlay loading',
      sheetTitle: 'Filter to-dos',
      sheetLabel: 'Status',
      filters: ['All', 'To do', 'Done'],
      apply: 'Apply',
      created: 'New to-do added (demo)',
      retried: 'Retry {n} succeeded',
      refreshed: 'Refreshed',
      exportFailed: 'Export failed: not enough storage',
      exporting: 'Exporting…',
      exported: 'Export complete',
      clearTitle: 'Clear all patrol records?',
      clearContent: "This can't be undone. Export a backup first.",
      clearOk: 'Clear',
      cleared: 'Cleared (demo, nothing was removed)',
      menuTitle: 'What should happen to this to-do?',
      menuDone: 'Mark done',
      menuRemind: 'Remind me tomorrow',
      menuShare: 'Hand over to Li Si',
      menuShareDesc: "They'll get a notification (demo)",
      menuDelete: 'Delete',
      menuDoneToast: 'Marked done',
      menuRemindToast: 'Reminder set for 09:00 tomorrow',
      menuShareToast: 'Handed over to Li Si',
      menuDeleteToast: 'Deleted (demo)',
      filtered: 'Filter: {label}',
      syncing: 'Syncing…',
      synced: 'Sync complete'
    },
    mine: {
      navTitle: 'Me',
      role: 'Example Co. · Admin',
      demoAccount: 'Demo account',
      general: 'General',
      appearance: 'Appearance',
      themeSystem: 'System',
      themeLight: 'Light',
      themeDark: 'Dark',
      language: 'Language',
      languageDesc: 'Switches page text and built-in button labels together',
      about: 'About',
      aboutFooter: 'This is the design system demo app. All data stays on this device; nothing goes to the cloud.',
      aboutRow: 'About the design system',
      demoRow: 'Demo mode',
      demoRowDesc: 'This demo always uses sample data',
      demoRowValue: 'On',
      reset: 'Reset local settings',
      appearanceToast: 'Appearance: {name}',
      languageToast: 'Language: English',
      resetTitle: 'Reset local settings?',
      resetContent: 'Appearance and language go back to their defaults. Nothing else is touched.',
      resetOk: 'Reset',
      resetDone: 'Defaults restored'
    },
    chat: {
      navTitle: 'AI assistant',
      newChat: 'New chat',
      stopped: 'Stopped',
      copy: 'Copy',
      regenerate: 'Regenerate',
      inputPlaceholder: 'Ask anything…',
      stop: 'Stop',
      send: 'Send',
      prompts: ['Weekly report', 'Edit notice', 'Translate', 'Headlines'],
      models: ['Hunyuan 4 Flash', 'Hunyuan 4', 'DeepSeek V4.1'],
      emptyInput: 'Type a question first',
      stoppedToast: 'Generation stopped',
      modelTitle: 'Choose a model (demo)',
      modelSwitched: 'Switched to {name}',
      alreadyNew: 'This is already a new chat',
      newTitle: 'Start a new chat?',
      newContent: 'The current chat will be cleared (demo data, nothing is saved).'
    },
    detail: {
      features: 'What it does',
      example: 'About this page',
      exampleText:
        'This page shows the "transparent nav bar + hero" detail layout: scroll up and the nav bar turns frosted and shows the title; the bottom action bar stays clear of the iPhone home indicator.',
      share: 'Share with a colleague',
      aboutName: 'Toolbox Hub Design',
      aboutDesc:
        'One set of tokens, two outputs for web and mini programs: warm orange, light and dark, a 4px spacing grid, shared states and motion.',
      aboutFeatures: [
        'Design tokens with automatic contrast checks',
        '19 mini program components, API-compatible with older projects',
        'Web components as classic scripts that work on double-click',
        'MIT license'
      ]
    }
  }
};

// 英文日期用的月份缩写
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 'en' 或 'zh'（其他值都按中文） */
function normalize(lang) {
  return lang === 'en' ? 'en' : 'zh';
}

/** 某种语言的全部文案；page 给出时返回该页文案并带上 common */
function strings(lang, page) {
  const all = STRINGS[normalize(lang)];
  return page ? Object.assign({ common: all.common }, all[page]) : all;
}

/** 把 {name} 占位符换成 vars 里的值 */
function fmt(text, vars) {
  return String(text).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? String(vars[k]) : m));
}

/** 问候语：按小时选词 */
function greeting(lang, hour) {
  const L = strings(lang, 'overview');
  if (normalize(lang) === 'en') {
    if (hour < 5) return L.night;
    if (hour < 12) return L.morning;
    if (hour < 18) return L.afternoon;
    return L.evening;
  }
  if (hour < 6) return L.night;
  if (hour < 11) return L.morning;
  if (hour < 13) return L.noon;
  if (hour < 18) return L.afternoon;
  return L.evening;
}

/** 日期：中文「12月30日 星期三」，英文「Wed, Dec 30」 */
function dateText(lang, d) {
  const L = strings(lang, 'overview');
  return fmt(L.date, {
    month: d.getMonth() + 1,
    monthName: MONTHS_EN[d.getMonth()],
    day: d.getDate(),
    week: L.weekdays[d.getDay()]
  });
}

module.exports = { STRINGS, strings, fmt, greeting, dateText, normalize };
