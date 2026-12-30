// 配置模板 / Config template
//
// 用法 / Usage:  cp config.example.js config.js ，然后把下面的占位符改成你自己的值。
//   Copy this file to config.js and replace the placeholders with your own values.
//   config.js 已被 .gitignore 忽略，不会提交到仓库。 / config.js is git-ignored.
//   警告：不要直接在本文件里填真实 envId，本文件会被提交。 / WARNING: do not put a real envId in THIS file, it is committed.
//
// 不创建 config.js 时，项目自动进入「演示模式」（不调用云端，使用预置演示数据）。
//   Without config.js the app runs in demo mode (no cloud calls, built-in sample data).
//
// 1) appid：微信公众平台 mp.weixin.qq.com -> 开发管理 -> 开发设置 -> AppID(小程序ID)。
//    appid: WeChat MP console -> Development -> Development Settings -> AppID.
//    AppID 还需要填到 project.config.json 的 appid 字段（该文件由开发者工具读取）。
// 2) envId：腾讯云 CloudBase 控制台 tcb.cloud.tencent.com -> 环境概览 -> 环境 ID。
//    envId: CloudBase console -> Environment overview -> Environment ID.
// 3) 成长计划报名入口 / Growth Plan sign-up:
//    CloudBase 控制台 -> 小程序成长计划（以控制台当前展示的入口为准）。
//    每个小程序只能参加一次。 / One mini program can join only once.
module.exports = {
  appid: 'your-appid-here',
  envId: 'your-env-id-here'
};
