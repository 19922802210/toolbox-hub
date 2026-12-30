// 我的页：入口清单与主题快捷项（路径必须都在 app.json 里，测试会校验）
const { localized, t } = require('../../utils/i18n');

const entry = (id, icon, path) => localized({ id, icon, path }, 'mine.entries.' + id, ['name', 'desc']);
const ENTRIES = [
  entry('favorites', 'star', '/pages/favorites/index'),
  entry('usage', 'doc', '/pages/usage/index'),
  entry('backup', 'backup', '/pages/backup/index'),
  entry('settings', 'settings', '/pages/settings/index'),
  entry('setup', 'doc', '/pages/setup/index'),
  entry('about', 'info', '/pages/about/index')
];

const THEME_QUICK = [
  {
    key: 'system',
    get name() {
      return t('common.themeSystem');
    }
  },
  {
    key: 'light',
    get name() {
      return t('common.themeLight');
    }
  },
  {
    key: 'dark',
    get name() {
      return t('common.themeDark');
    }
  }
];

const themeRows = (current) => THEME_QUICK.map((t) => ({ key: t.key, name: t.name, selected: t.key === current }));

// 页面里每次现取，保证切换语言后是新文案
const entries = () => ENTRIES.map((e) => Object.assign({}, e));

module.exports = { entries, ENTRIES, THEME_QUICK, themeRows };
