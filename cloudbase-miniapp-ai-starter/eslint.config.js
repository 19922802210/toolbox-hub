// ESLint 扁平配置：识别小程序全局变量；test/ 与 scripts/ 使用 Node 环境
const js = require('@eslint/js');
const globals = require('globals');

const miniprogram = {
  wx: 'readonly',
  App: 'readonly',
  Page: 'readonly',
  Component: 'readonly',
  Behavior: 'readonly',
  getApp: 'readonly',
  getCurrentPages: 'readonly',
  requirePlugin: 'readonly',
  getRegExp: 'readonly',
  getDate: 'readonly'
};

module.exports = [
  // utils/qrcode.js 是第三方库原文，不检查
  { ignores: ['node_modules/**', '*.zip', 'utils/qrcode.js'] },
  js.configs.recommended,
  {
    rules: { 'no-unused-vars': ['error', { caughtErrors: 'none', args: 'after-used' }] }
  },
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: {
        ...miniprogram,
        module: 'writable',
        require: 'readonly',
        exports: 'writable',
        console: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly'
      }
    }
  },
  {
    files: ['test/**/*.js', 'scripts/**/*.js', 'docs/**/*.js', 'eslint.config.js'],
    languageOptions: { globals: { ...globals.node } }
  }
];
