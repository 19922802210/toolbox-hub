// README 截图配置：用仓库的小程序预览器 tools/wx-preview 生成（近似渲染，非开发者工具或真机截图）
// 用法（仓库根目录）：node tools/wx-preview/shoot.js --config miniapp-toolbox/docs/shots.config.js
// 英文截图：设置存在 utils/storage.js 的 'dl:settings' 键里；storage 写对象，shoot.js 会自己转成 JSON。
// 之前写成 JSON 字符串、键名少了 'dl:' 前缀，英文截图实际是中文。
// English shot: settings live under the 'dl:settings' key (utils/storage.js); pass an object, shoot.js serializes it.
const en = { 'dl:settings': { lang: 'en' } };
// 云同步页「已开启」：调用页面的开关方法，确认预览器里的弹窗，再等演示模式（本机模拟云端）同步完、提示消失
// Cloud sync "on": call the page's toggle handler, confirm the preview dialog, wait for the demo sync and its toast
const enableCloud = [
  { wait: 300 },
  { eval: 'void window.__wxPreview.topPage().ctl.instance.onToggle({ detail: { value: true } })' },
  { wait: 500 },
  { eval: 'window.__wx.pendingDialog && window.__wx.pendingDialog.confirm()' },
  { wait: 4500 }
];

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
    { name: 'settings-en', page: 'pages/settings/index', themes: ['light'], storage: en },
    { name: 'cloud', page: 'pages/cloud/index', themes: ['light'] },
    { name: 'cloud-on', page: 'pages/cloud/index', themes: ['light'], actions: enableCloud },
    { name: 'cloud-on-en', page: 'pages/cloud/index', themes: ['dark'], storage: en, actions: enableCloud }
  ]
};
