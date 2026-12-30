// 全仓 ESLint 扁平配置（ESLint 10）
// 规则：先给所有 .js 浏览器环境 + CommonJS（网页项目用经典脚本 + UMD 写法，双击 index.html 即可运行），
// 再按目录覆盖：小程序目录加小程序全局变量，云函数、测试、脚本、开发工具用 Node 环境。
// 子目录如果自带 eslint.config.js（例如可单独拆仓的模板），ESLint 10 会对该目录的文件改用它自己的配置。
const js = require('@eslint/js');
const globals = require('globals');

// 小程序运行时全局变量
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

const MINIAPPS = ['miniapp-toolbox', 'cloudbase-miniapp-ai-starter'];

module.exports = [
  {
    ignores: [
      '**/node_modules/**',
      '**/coverage/**',
      '**/dist/**',
      '**/lib/**',
      '**/vendor/**',
      '**/*.min.js',
      // 小程序里的第三方二维码库原文
      '**/utils/qrcode.js'
    ]
  },
  js.configs.recommended,
  {
    files: ['**/*.js', '**/*.cjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'commonjs',
      globals: { ...globals.browser }
    },
    rules: {
      'no-unused-vars': [
        'error',
        {
          args: 'after-used',
          caughtErrors: 'none',
          ignoreRestSiblings: true,
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_'
        }
      ],
      'no-var': 'error',
      'prefer-const': ['error', { destructuring: 'all' }],
      eqeqeq: ['error', 'smart'],
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      // 下面这些只抓真错误、几乎没有误报：抛出非 Error、把模板写成普通引号、
      // 回调忘了 return、循环条件永远不变、只跑一次的循环等。
      // 没有开 no-promise-executor-return：`new Promise((r) => setTimeout(r, ms))` 这种无害写法会被它报错
      'no-throw-literal': 'error',
      'prefer-promise-reject-errors': 'error',
      'no-template-curly-in-string': 'error',
      'array-callback-return': 'error',
      'no-unmodified-loop-condition': 'error',
      'no-unreachable-loop': 'error',
      'no-self-compare': 'error',
      'no-constructor-return': 'error',
      'no-sequences': 'error',
      'no-return-assign': 'error',
      'no-new-wrappers': 'error',
      'no-extend-native': 'error',
      'no-caller': 'error',
      'no-proto': 'error',
      'no-script-url': 'error',
      'default-case-last': 'error',
      radix: 'error'
    }
  },
  {
    files: ['**/*.mjs'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.browser } }
  },
  {
    // 小程序：ES2022 语法交给开发者工具编译，全局变量用小程序的
    files: MINIAPPS.map((d) => `${d}/**/*.js`),
    languageOptions: { ecmaVersion: 2022, globals: { ...miniprogram } }
  },
  {
    // Service Worker
    files: ['**/sw.js', '**/service-worker.js'],
    languageOptions: { globals: { ...globals.serviceworker } }
  },
  {
    // Node 环境：仓库脚本、各项目的测试与脚本、云函数、开发工具、配置文件
    files: [
      'scripts/**/*.js',
      '**/test/**/*.js',
      '**/tests/**/*.js',
      '**/scripts/**/*.js',
      '**/cloudfunctions/**/*.js',
      'tools/**/*.js',
      '**/*.config.js',
      '**/*.cjs',
      '**/*.mjs'
    ],
    languageOptions: { globals: { ...globals.node } }
  }
];
