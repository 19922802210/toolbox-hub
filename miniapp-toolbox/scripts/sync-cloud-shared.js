// 把云函数共享模块从 scripts/cloud-shared/ 复制到各云函数的 shared/ 目录。
// 每个云函数是单独上传部署的，不能引用目录外的文件，所以共享代码要各放一份；
// 权威版本只有 scripts/cloud-shared/ 这一份，改完运行本脚本，单测会检查复制品与权威版本一致。
//
// 用法：
//   node scripts/sync-cloud-shared.js          复制（覆盖各云函数 shared/ 下的同名文件）
//   node scripts/sync-cloud-shared.js --check  只检查，不一致时退出码 1
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(__dirname, 'cloud-shared');
const FN_ROOT = path.join(ROOT, 'cloudfunctions');

const COMMON = [
  'errors.js',
  'ids.js',
  'caller.js',
  'validate.js',
  'day.js',
  'limits.js',
  'quota.js',
  'burst.js',
  'log.js'
];
// 每个云函数需要哪些共享文件（只复制用得到的，减小部署包）
const PLAN = {
  'hub-sync': COMMON,
  'hub-usage': COMMON.concat(['models.js']),
  'hub-ai': COMMON.concat(['models.js', 'tokens.js'])
};

/** 列出所有「源文件 → 复制品」对 */
function pairs(root = ROOT) {
  const out = [];
  Object.keys(PLAN).forEach((fn) => {
    PLAN[fn].forEach((file) => {
      out.push({
        fn,
        file,
        src: path.join(root, 'scripts', 'cloud-shared', file),
        dest: path.join(root, 'cloudfunctions', fn, 'shared', file)
      });
    });
  });
  return out;
}

/** 检查复制品：缺失、内容不同、shared/ 里多出来的文件都算问题 */
function check(root = ROOT) {
  const problems = [];
  pairs(root).forEach((p) => {
    if (!fs.existsSync(p.dest)) problems.push(`${p.fn}/shared/${p.file} 缺失`);
    else if (fs.readFileSync(p.src, 'utf8') !== fs.readFileSync(p.dest, 'utf8'))
      problems.push(`${p.fn}/shared/${p.file} 与 scripts/cloud-shared/${p.file} 不一致`);
  });
  Object.keys(PLAN).forEach((fn) => {
    const dir = path.join(root, 'cloudfunctions', fn, 'shared');
    if (!fs.existsSync(dir)) return;
    fs.readdirSync(dir).forEach((name) => {
      if (!PLAN[fn].includes(name)) problems.push(`${fn}/shared/${name} 不在复制清单里`);
    });
  });
  return problems;
}

function write(root = ROOT) {
  pairs(root).forEach((p) => {
    fs.mkdirSync(path.dirname(p.dest), { recursive: true });
    fs.copyFileSync(p.src, p.dest);
  });
}

function main() {
  if (process.argv.includes('--check')) {
    const problems = check();
    problems.forEach((p) => console.log('  ' + p));
    console.log(
      problems.length
        ? `共享模块不一致：${problems.length} 处 / Shared modules out of sync: ${problems.length}`
        : '共享模块一致 / Shared modules in sync'
    );
    process.exit(problems.length ? 1 : 0);
  }
  write();
  const problems = check();
  console.log(
    problems.length
      ? problems.join('\n')
      : `已同步 ${pairs().length} 个文件到 ${Object.keys(PLAN).length} 个云函数 / Synced ${pairs().length} files into ${Object.keys(PLAN).length} cloud functions`
  );
}

if (require.main === module) main();

module.exports = { PLAN, COMMON, pairs, check, write, SRC, FN_ROOT };
