// 中文文案：综合工具箱的品牌名、模板包页、首页个性化页，以及在底座页面上新增或改写的文案（同名分区逐个 key 合并）
module.exports = {
  common: {
    appName: '综合工具箱'
  },
  home: {
    toolsTitle: '常用工具',
    pinsEdit: '编辑',
    pinsAdd: '添加',
    greetName: '{greeting}，{name}',
    dayUnit: '天',
    recentEmptyDesc: '用过的工具和文案模板会出现在这里'
  },
  settings: {
    personalTitle: '个性化',
    personalHint: '决定文案工坊、AI 对话预设和首页显示哪些内容。',
    packsEntry: '模板包',
    homeEntry: '首页个性化',
    packsOn: '已开启：{names}',
    nameSep: '、',
    homeWithName: '称呼「{name}」 · 常用 {n}/{max}',
    homeNoName: '未填称呼 · 常用 {n}/{max}'
  },
  copy: {
    packSummary: '已开启 {n}/{total} 个模板包',
    focusPre: '只看：',
    focusAll: '查看全部',
    managePacks: '管理模板包'
  },
  backup: {
    exportHint:
      '包含设置（含模板包开关、首页常用和称呼）、会话、收藏、用量、生图记录、倒数日和草稿。不含图片文件，不含任何密钥。',
    sumCountdowns: '倒数日 {n} 条'
  },
  backupCheck: {
    packs: '模板包设置格式错误',
    pins: '首页常用设置格式错误',
    nickname: '称呼格式错误'
  },
  about: {
    privacy1:
      '默认情况下，对话、收藏、画廊记录、倒数日、设置（含模板包、首页常用和称呼）和用量都只保存在本机的小程序本地存储里，不上传到我们的服务器（我们没有服务器）。只有你在「设置 → 云同步（实验）」里手动开启后，会话、收藏、画廊的提示词、文案草稿、设置（不含主题）和每日用量才会同步到本小程序自己的云开发环境，可以随时关闭、导出或删除。19 个小工具全部在本机计算，不联网。',
    tagline: '装上就能用：AI 对话、生图、行业文案模板包和 19 个本地小工具',
    basedOn: '基于开源模板 cloudbase-miniapp-ai-starter，MIT 许可',
    limitNote:
      '如果你的小程序是个人主体：AI 问答类能力官方要求「深度合成」类目，个人主体不可用，只适合体验版自用，不能正式发布。企业主体上线前请自行确认服务类目、备案和内容安全要求。'
  },
  packsPage: {
    navTitle: '模板包',
    errorTitle: '读取模板包设置失败',
    intro:
      '按需开启行业模板包：开启后文案工坊多出这个包的模板，首页「功能入口」多一个直达入口，AI 对话的预设里多出这个包的预设。关闭只是隐藏，填过的草稿和收藏不会删除。',
    always: '始终开启',
    templatesLabel: '模板',
    presetsLabel: '对话预设',
    countText: '{n} 个模板 · {m} 个对话预设',
    foot: '模板包开关保存在本机设置里，会随「数据备份」一起导出。',
    openCopy: '去文案工坊看看',
    unknown: '没有这个模板包',
    alwaysOn: '通用办公包始终开启',
    onToast: '已开启{name}',
    offToast: '已关闭{name}',
    offToastPins: '已关闭{name}，首页常用里的 {n} 个模板暂时隐藏'
  },
  personalize: {
    navTitle: '首页个性化',
    errorTitle: '读取设置失败',
    nameTitle: '问候称呼',
    nameHint: '可以不填。填了之后首页问候显示为「早上好，张三」这样。',
    namePh: '例如：张三（最多 12 个字）',
    previewPre: '首页显示：',
    saveName: '保存称呼',
    clearName: '清除称呼',
    nameLong: '称呼最多 {n} 个字',
    nameSaved: '称呼已保存',
    nameCleared: '已清除称呼',
    pinsTitle: '常用工具',
    countText: '已固定 {n}/{max} 个',
    pinsHint: '显示在首页「常用工具」宫格里，可以是工具或文案模板。用箭头调整顺序。',
    pinsEmptyTitle: '还没有固定任何工具',
    pinsEmptyDesc: '从下面挑几个常用的工具或模板',
    hiddenNote: '所在模板包已关闭，首页暂不显示',
    kindTool: '工具',
    kindCopy: '文案模板',
    moveUp: '上移',
    moveDown: '下移',
    remove: '移除',
    reset: '恢复默认',
    resetTitle: '恢复默认常用',
    resetBody: '首页常用会换回默认的一组工具，当前的选择会被替换。确定吗？',
    resetBtn: '恢复',
    resetDone: '已恢复默认',
    addTitle: '添加到常用',
    addHint: '点一下添加，再点一下移除',
    fullHint: '已经满 8 个了，先移除一些再添加',
    tab_tool: '工具',
    tab_copy: '文案模板',
    toolsGroup: '全部工具（{n}）',
    morePacks: '想要更多模板？去开启模板包',
    added: '已添加到首页',
    removed: '已从首页移除',
    pinUnknown: '没有这个工具或模板',
    pinDup: '已经在常用里了',
    pinFull: '常用最多 {n} 个，先移除一些'
  }
};
