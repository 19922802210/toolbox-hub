// README 截图配置：用仓库的小程序预览器 tools/wx-preview 生成（近似渲染，非开发者工具或真机截图）
// 用法（仓库根目录）：node tools/wx-preview/shoot.js --config miniapp-toolbox/docs/shots.config.js
const en = JSON.stringify({ settings: { lang: 'en' } });

module.exports = {
  root: __dirname + '/..',
  out: __dirname + '/screenshots',
  now: '2026-12-30T09:41:00+08:00',
  scale: 1,
  shots: [
    { name: 'home', page: 'pages/home/index' },
    { name: 'chat', page: 'pages/chat/index', themes: ['light'] },
    { name: 'image', page: 'pages/image/index', themes: ['light'] },
    { name: 'copy', page: 'pages/copy/index', themes: ['light'] },
    { name: 'tools', page: 'pages/tools/index', themes: ['dark'] },
    { name: 'tool-rmb', page: 'pages/tools/rmb/index', themes: ['light'] },
    { name: 'packs', page: 'pages/packs/index', themes: ['light'] },
    { name: 'settings-en', page: 'pages/settings/index', themes: ['light'], storage: en }
  ]
};
