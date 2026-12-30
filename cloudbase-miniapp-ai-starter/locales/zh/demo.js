// 中文文案：演示模式的提示条、配置说明页、演示相关提示
module.exports = {
  demoUi: {
    bannerText: '演示模式：回复为预置示例，未调用云开发',
    bannerAction: '如何开启真实 AI',
    setupTitle: '配置说明',
    setupModeLabel: '当前模式',
    modeDemo: '演示模式（未配置环境 ID）',
    modeReal: '真实模式（已配置环境 ID）',
    setupIntro:
      '没有配置云开发环境时，小程序自动进入演示模式：对话返回预置示例回复，生图返回本地占位图，不会消耗任何额度。',
    stepsTitle: '开启真实 AI 的步骤',
    steps: [
      '把项目根目录的 config.example.js 复制一份，命名为 config.js（该文件已被 .gitignore 忽略，不会被提交）。',
      '在 config.js 里填入自己的小程序 appid 和云开发环境 ID（envId）。',
      '把 project.config.json 里的 appid 改成自己的 AppID，微信开发者工具里不要用游客模式。',
      '在开发者工具中开通云开发，基础库调到 3.17.4 以上，重新编译。',
      '回到本页确认当前模式显示为「真实模式」，提示条会自动消失。'
    ],
    judgeTitle: '如何判断当前模式',
    judge: '环境 ID 为空，或仍是 your-xxx、<xxx> 之类的占位符，就是演示模式；填了真实环境 ID 即为真实模式。',
    quotaTitle: '额度说明',
    quota:
      '额度来源取决于调用方式：小程序基础库直接调用、小程序调云函数/云托管、云开发控制台，三类各有各的规则，请以云开发控制台显示为准，不要开通付费。',
    copyPath: '复制文件名',
    copied: '已复制 config.example.js',
    back: '返回',
    demoTag: '示例',
    clearDemo: '清除演示数据',
    clearDemoDone: '演示数据已清除',
    clearDemoNone: '没有可清除的演示数据',
    imageNote: '演示模式：这是本地占位图，不是 AI 生成的结果'
  }
};
