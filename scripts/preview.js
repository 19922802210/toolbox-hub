#!/usr/bin/env node
/**
 * 网页预览 / Web preview：一条命令打开全部项目 / one command to open every project
 *
 *   bash scripts/preview.sh            # 然后浏览器打开 http://127.0.0.1:8080/
 *   bash scripts/preview.sh --port 9000
 *
 * 首页列出每个项目：网页工具直接打开，小程序用 tools/wx-preview 在浏览器里近似渲染（不是真机，真机以微信开发者工具为准）。
 * 只监听 127.0.0.1，只读，拒绝目录穿越。需要在远程机器上看的话，用 SSH 端口转发，不要直接暴露。
 * The home page lists every project: web tools open directly; mini programs are approximately rendered in the browser by
 * tools/wx-preview (not a device; WeChat DevTools / a phone has the final say). Listens on 127.0.0.1 only, read-only,
 * no path traversal. On a remote machine use SSH port forwarding instead of exposing the port.
 */
'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const argPort = process.argv.indexOf('--port');
const PORT = argPort > 0 ? Number(process.argv[argPort + 1]) : 8080;

const WEB = [
  [
    'property-office-desk',
    '物业办公工具台',
    'Property Office Desk',
    '排班、考勤、档案盒、夜间抽查，导出 Excel / A4 打印',
    'Rosters, attendance, archive boxes, night checks; Excel and A4 print'
  ],
  [
    'ai-chat-workbench',
    'AI 聊天工作台',
    'AI Chat Workbench',
    '自带接口、并排对比；默认演示模式',
    'Bring your own API, side-by-side compare; demo mode by default'
  ],
  [
    'shift-scheduler',
    '智能排班求解器',
    'Shift Scheduler',
    '约束求解、无解诊断、Excel 导出',
    'Constraint solver, infeasibility diagnosis, Excel export'
  ],
  [
    'patrol-pwa',
    '物业安全巡检',
    'Patrol PWA',
    '离线巡检、工单、统计图表，可安装',
    'Offline patrols, work orders, charts, installable'
  ],
  [
    'knowledge-base',
    '个人知识库',
    'Knowledge Base',
    'Markdown、双向链接、关系图谱',
    'Markdown, wiki links, link graph'
  ],
  ['brand-studio', '品牌设计生成器', 'Brand Studio', 'Logo 编辑、品牌色卡、导出', 'Logo editor, brand palette, export'],
  [
    'mall-tycoon',
    '商场物业经营模拟',
    'Mall Tycoon',
    '经营模拟游戏，每月结算',
    'Business simulation with monthly settlement'
  ],
  [
    'design-system/gallery',
    '设计系统组件展示',
    'Design System Gallery',
    '设计令牌与网页组件',
    'Design tokens and web components'
  ]
];
const MINI = [
  ['miniapp-toolbox', '综合工具箱', 'All-in-One Toolbox', 5178, 'pages/home/index'],
  ['cloudbase-miniapp-ai-starter', 'CloudBase AI Starter', 'CloudBase AI Starter', 5179, 'pages/home/index'],
  ['design-system/miniprogram', '设计系统示例小程序', 'Design-system demo app', 5180, 'pages/overview/index']
];

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm'
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function home() {
  const web = WEB.filter((w) => fs.existsSync(path.join(ROOT, w[0]))).map(
    (w) =>
      `<a class="card" href="/${w[0]}/${w[0].includes('gallery') ? 'index.html' : ''}"><b>${esc(w[1])} <small>${esc(w[2])}</small></b><span>${esc(w[3])}<br>${esc(w[4])}</span></a>`
  );
  const mini = MINI.filter((m) => fs.existsSync(path.join(ROOT, m[0]))).map(
    (m) =>
      `<a class="card" href="http://127.0.0.1:${m[3]}/?page=${m[4]}&amp;theme=light&amp;device=iphone14" target="_blank" rel="noopener"><b>${esc(m[1])} <small>${esc(m[2])}</small></b><span>小程序 · 浏览器近似渲染（可切深浅、机型）<br>Mini program · approximate render (theme and device switchable)</span></a>`
  );
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>工具箱中枢 · Toolbox Hub</title><link rel="icon" href="data:,">
<style>:root{--bg:#f6f4f1;--card:#fff;--t:#1e1a16;--t2:#5a524b;--b:#e2ddd6;--p:#ba4603}@media(prefers-color-scheme:dark){:root{--bg:#121010;--card:#1c1917;--t:#f3eee8;--t2:#bbb1a7;--b:#36302b;--p:#ff9c57}}
body{margin:0;background:var(--bg);color:var(--t);font:15px/1.6 system-ui,-apple-system,'Segoe UI','PingFang SC','Noto Sans SC',sans-serif}main{max-width:960px;margin:0 auto;padding:24px 16px 48px}h1{font-size:24px;margin:0 0 4px}h2{font-size:16px;margin:28px 0 10px;color:var(--t2)}p{color:var(--t2);margin:0}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px}.card{display:block;background:var(--card);border:1px solid var(--b);border-radius:14px;padding:14px 16px;color:inherit;text-decoration:none}.card:hover,.card:focus-visible{border-color:var(--p);outline:none}.card b{display:block}.card small{color:var(--t2);font-weight:400}.card span{display:block;margin-top:4px;font-size:13px;color:var(--t2)}</style></head>
<body><main><h1>工具箱中枢 · Toolbox Hub</h1><p>本机预览，数据只存在这台电脑的浏览器里。 Local preview; data stays in this browser.</p>
<h2>网页工具 · Web tools</h2><div class="grid">${web.join('')}</div>
<h2>小程序 · Mini programs</h2><div class="grid">${mini.join('')}</div>
<h2>验收 · Acceptance</h2><p><code>bash scripts/accept.sh</code> — 单测、浏览器端到端、三档主题、手机 / 电脑、无假按钮巡检，一条命令。 Unit tests, browser end-to-end, three-way theme, phone / desktop and dead-button audit in one command.</p></main></body></html>`;
}

const server = http.createServer((req, res) => {
  let rel;
  try {
    rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  } catch {
    res.writeHead(400).end('bad request');
    return;
  }
  if (rel === '/' || rel === '/index.html') {
    res.writeHead(200, { 'Content-Type': TYPES['.html'] }).end(home());
    return;
  }
  const file = path.join(ROOT, path.normalize(rel));
  if (
    !file.startsWith(ROOT + path.sep) ||
    /(^|[\\/])(\.git|node_modules)([\\/]|$)/.test(path.relative(ROOT, file)) ||
    /config\.(local\.)?js$/.test(file)
  ) {
    res.writeHead(403).end('forbidden');
    return;
  }
  let target = file;
  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target = path.join(target, 'index.html');
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
    res.writeHead(404).end('not found');
    return;
  }
  res.writeHead(200, {
    'Content-Type': TYPES[path.extname(target)] || 'application/octet-stream',
    'Cache-Control': 'no-cache'
  });
  fs.createReadStream(target).pipe(res);
});

const kids = [];
server.on('error', (e) => {
  console.error(
    e.code === 'EADDRINUSE' ? `端口 ${PORT} 被占用，用 --port 换一个 / port ${PORT} is busy, use --port` : e.message
  );
  process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(`工具箱中枢预览 / Toolbox Hub preview: http://127.0.0.1:${PORT}/`);
  for (const m of MINI) {
    if (!fs.existsSync(path.join(ROOT, m[0]))) continue;
    const k = spawn(
      'node',
      [path.join(ROOT, 'tools', 'wx-preview', 'serve.js'), path.join(ROOT, m[0]), '--port', String(m[3])],
      { stdio: 'ignore' }
    );
    k.on('error', () => {});
    kids.push(k);
  }
  console.log(
    '小程序预览在 5178–5180 端口（需要先 cd tools/wx-preview && npm install）/ mini program previews on ports 5178–5180 (run npm install in tools/wx-preview first)'
  );
});
const stop = () => {
  kids.forEach((k) => k.kill());
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
