// 本地打包（可选）：node scripts/pack.js
// 在项目目录的上一级生成「文件夹名-20261229.zip」（本模块为 miniapp-toolbox-20261229.zip）；zip 已被 .gitignore 排除，不提交。
// 不装依赖：Windows 用 PowerShell Compress-Archive，其他系统用 zip 命令。
const path = require('path');
const fs = require('fs');
const { spawnSync } = require('child_process');

const projectDir = path.resolve(__dirname, '..');
const name = path.basename(projectDir);
const parent = path.dirname(projectDir);
const out = path.join(parent, name + '-20261229.zip');
const EXCLUDE = ['.git', 'node_modules', 'project.private.config.json', '*.log'];

if (fs.existsSync(out)) fs.unlinkSync(out);

let r;
if (process.platform === 'win32') {
  // Compress-Archive 不支持排除，先列出要打包的项
  const items = fs.readdirSync(projectDir).filter((n) => !EXCLUDE.includes(n) && !n.endsWith('.log'));
  const list = items.map((n) => `'${path.join(projectDir, n).replace(/'/g, "''")}'`).join(',');
  r = spawnSync(
    'powershell',
    ['-NoProfile', '-Command', `Compress-Archive -Path ${list} -DestinationPath '${out.replace(/'/g, "''")}'`],
    { stdio: 'inherit' }
  );
} else {
  const args = ['-r', out, name];
  // 目录要同时排除目录本身和其下全部内容
  for (const e of EXCLUDE) args.push('-x', `${name}/${e}`, `${name}/${e}/*`, `${name}/**/${e}`, `${name}/**/${e}/*`);
  r = spawnSync('zip', args, { cwd: parent, stdio: 'inherit' });
}
if (r.error || r.status !== 0) {
  console.error('打包失败：' + (r.error ? r.error.message : '退出码 ' + r.status));
  process.exit(1);
}
console.log('已生成 ' + out);
