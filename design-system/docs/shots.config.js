// 设计系统示例小程序的截图配置：node tools/wx-preview/shoot.js --config design-system/docs/shots.config.js
// 规格见 docs/CONVENTIONS.md §8：手机 390 宽、PNG、单张尽量小于 300KB；固定时间 09:41。
const path = require('path');

module.exports = {
  root: path.join(__dirname, '..', 'miniprogram'),
  out: path.join(__dirname, 'screenshots'),
  now: '2026-12-30T09:41:00+08:00',
  scale: 1,
  shots: [
    { name: 'mp-overview', page: 'pages/overview/index' },
    { name: 'mp-components', page: 'pages/components/index' },
    { name: 'mp-states', page: 'pages/states/index', themes: ['light'], wait: 1600 },
    {
      name: 'mp-states-error',
      page: 'pages/states/index',
      themes: ['dark'],
      wait: 1500,
      actions: [{ eval: "window.__wxPreview.topPage().ctl.instance.setData({ status: 'error' })" }]
    },
    { name: 'mp-mine', page: 'pages/mine/index' },
    {
      name: 'mp-chat',
      page: 'pages/chat/index',
      actions: [
        { eval: "window.__wxPreview.topPage().ctl.instance.ask('帮我写本周周报', 'weekly')" },
        { wait: 3800 },
        { eval: "window.__wxPreview.topPage().ctl.instance.ask('改一下车库维修通知', 'notice')" },
        { wait: 4200 }
      ]
    },
    { name: 'mp-detail', page: 'pages/detail/index', q: 'key=patrol' }
  ]
};
