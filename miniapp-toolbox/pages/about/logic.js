// 关于页纯函数：信息行与说明文案。环境 ID、版本由页面从 globalData 传入，这里不写死
const { MODELS, DEFAULT_MODEL, PHASE3_START, getModel, usableModelIds } = require('../../config/models');
const { t } = require('../../utils/i18n');

// 日期都取自模型配置，避免文案和 config 不一致
const RETIRE_DATE = (MODELS.find((m) => m.retireAt) || {}).retireAt;
const retireDay = () => (RETIRE_DATE ? RETIRE_DATE.slice(0, 10) : '');
const phase3Day = () => PHASE3_START.slice(0, 10);
const nameOf = (id) => (getModel(id) || {}).name || id;

function infoRows({ envId, version, sdkVersion }) {
  return [
    { label: t('about.envLabel'), value: envId || t('about.notConfigured'), copy: !!envId },
    { label: t('about.appVersion'), value: version || t('about.unknown'), copy: false },
    { label: t('about.sdkVersion'), value: sdkVersion || t('about.unknown'), copy: false }
  ];
}

// 额度说明：模型名单与日期都来自 config/models.js，按当前时间列出可抵扣的模型
function quotaParagraphs(now = Date.now()) {
  const ids = usableModelIds(now);
  const names = ids.map(nameOf).join(t('about.nameSep'));
  const ending = MODELS.filter((m) => m.quotaUntil)
    .map((m) => m.name)
    .join(t('about.nameSep'));
  const coming = MODELS.filter((m) => m.quotaFrom)
    .map((m) => m.name)
    .join(t('about.nameSep'));
  return [
    t('about.quota1', { n: ids.length, names }),
    t('about.quota2'),
    t('about.quota3'),
    t('about.quota4', { ending, coming, from: phase3Day(), day: retireDay(), fallback: nameOf(DEFAULT_MODEL) }),
    t('about.quota6'),
    t('about.quota5')
  ];
}

// 说明文案按当前语言现取，页面在切换语言后重新调用
const limitNote = () => t('about.limitNote');

const LIBS = [
  {
    name: 'qrcode-generator',
    version: '1.4.4',
    get use() {
      return t('about.libQrcode');
    },
    license: 'MIT',
    author: 'Kazuhiko Arase',
    source: 'https://github.com/kazuhikoarase/qrcode-generator'
  }
];
const libs = () => LIBS.map((x) => Object.assign({}, x));

const privacy = () => [1, 2, 3, 4].map((i) => t('about.privacy' + i));

module.exports = {
  infoRows,
  quotaParagraphs,
  limitNote,
  libs,
  LIBS,
  privacy,
  retireDay,
  phase3Day,
  get LIMIT_NOTE() {
    return limitNote();
  },
  get PRIVACY() {
    return privacy();
  }
};
