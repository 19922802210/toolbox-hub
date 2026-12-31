#!/usr/bin/env node
'use strict';
/**
 * 小程序接入自己的 AppID / 环境 ID：
 *   node scripts/setup-miniprogram.js <小程序文件夹> --appid <你的 AppID / your AppID> [--env <环境 ID / env ID>]
 *
 * - AppID 写进 <文件夹>/project.private.config.json（开发者工具优先读它，已被 .gitignore 忽略，不会被提交）
 * - 给了 --env 时，从 config.example.js 生成 <文件夹>/config.js（同样被忽略），填入 AppID 和环境 ID，小程序就进入真实模式
 * 仓库里的 project.config.json 不写任何 AppID（也不写游客号），导入时由开发者工具或本脚本填写。
 *
 * Connect a mini program to your own AppID / environment ID. The AppID goes into project.private.config.json and
 * --env generates config.js from config.example.js; both files are git-ignored. Exit code 0 on success, 2 on bad input.
 */
const fs = require('fs');
const path = require('path');

const APPID_RE = /^wx[0-9a-f]{16}$/;
const ENV_RE = /^[a-z0-9][a-z0-9-]{3,62}$/i;

/** 解析参数；出错时返回 { error } */
function parseArgs(argv) {
  const out = { dir: null, appid: null, env: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--appid' || a === '--env') {
      const v = argv[i + 1];
      if (!v || v.startsWith('--')) return { error: `${a} 缺少取值 / ${a} needs a value` };
      out[a.slice(2)] = v;
      i++;
    } else if (a.startsWith('--')) {
      return { error: `不认识的参数 / unknown option: ${a}` };
    } else if (!out.dir) {
      out.dir = a;
    } else {
      return { error: `多余的参数 / extra argument: ${a}` };
    }
  }
  if (!out.dir) return { error: '缺少小程序文件夹 / missing mini program folder' };
  if (!out.appid) return { error: '缺少 --appid / missing --appid' };
  if (!APPID_RE.test(out.appid))
    return {
      error:
        'AppID 应是 wx 加 16 位十六进制，在微信公众平台「开发管理 → 开发设置」里查看 / the AppID is wx plus 16 hex digits'
    };
  if (out.env && !ENV_RE.test(out.env))
    return {
      error: '环境 ID 只能有字母、数字和短横线 / the environment ID may only contain letters, digits and dashes'
    };
  return out;
}

/** 写入配置，返回写了哪些文件 */
function setup(root, opts) {
  const dir = path.resolve(root, opts.dir);
  if (!fs.existsSync(path.join(dir, 'app.json')) || !fs.existsSync(path.join(dir, 'project.config.json'))) {
    throw new Error(`不是小程序文件夹（缺少 app.json 或 project.config.json）/ not a mini program folder: ${opts.dir}`);
  }
  const written = [];
  const priv = path.join(dir, 'project.private.config.json');
  let cfg = {};
  if (fs.existsSync(priv)) {
    try {
      cfg = JSON.parse(fs.readFileSync(priv, 'utf8')) || {};
    } catch (e) {
      cfg = {};
    }
  }
  cfg.appid = opts.appid;
  fs.writeFileSync(priv, JSON.stringify(cfg, null, 2) + '\n');
  written.push(priv);
  if (opts.env) {
    const example = path.join(dir, 'config.example.js');
    if (!fs.existsSync(example)) throw new Error(`缺少 config.example.js / missing config.example.js in ${opts.dir}`);
    let text = fs.readFileSync(example, 'utf8');
    text = text
      .replace(/appid:\s*'[^']*'/, `appid: '${opts.appid}'`)
      .replace(/envId:\s*'[^']*'/, `envId: '${opts.env}'`);
    const target = path.join(dir, 'config.js');
    fs.writeFileSync(target, text);
    written.push(target);
  }
  return written;
}

function main(argv, root) {
  const opts = parseArgs(argv);
  if (opts.error) {
    console.error(opts.error);
    console.error(
      '用法 / usage: node scripts/setup-miniprogram.js <folder> --appid <你的 AppID / your AppID> [--env <环境 ID / env ID>]'
    );
    return 2;
  }
  try {
    const files = setup(root, opts);
    files.forEach((f) => console.log(`已写入 / written: ${path.relative(root, f)}`));
    console.log(
      opts.env
        ? '下一步：开发者工具重新编译，顶部「演示模式」提示条消失即接入成功 / Next: recompile in DevTools; the demo banner disappears'
        : '下一步：开发者工具重新打开项目；要真实调用 AI 再加 --env 你的环境ID / Next: reopen in DevTools; add --env for real AI calls'
    );
    return 0;
  } catch (e) {
    console.error(e.message);
    return 2;
  }
}

if (require.main === module) process.exitCode = main(process.argv.slice(2), path.resolve(__dirname, '..'));

module.exports = { parseArgs, setup, main, APPID_RE };
