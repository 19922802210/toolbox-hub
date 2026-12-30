/* global wx */
// 示例小程序的语言设置：保存用户的选择，没选过就跟随微信语言。
// Demo app language setting: remembers the user's choice, otherwise follows WeChat's language.
const ui = require('../utils/dl-ui');

const LANG_KEY = 'dl-demo-lang';

/** 读保存的语言；没保存过就跟随微信的语言 */
function savedLang() {
  try {
    const v = wx.getStorageSync(LANG_KEY);
    if (v === 'zh' || v === 'en') return v;
  } catch (e) {
    /* 存储不可用时跟随系统 */
  }
  try {
    const info = wx.getAppBaseInfo ? wx.getAppBaseInfo() : wx.getSystemInfoSync();
    return String((info && info.language) || '').startsWith('en') ? 'en' : 'zh';
  } catch (e) {
    return 'zh';
  }
}

/** 切换并保存语言；lang 为 null 时清掉保存的值，回到跟随系统。返回生效的语言 */
function setLang(lang) {
  try {
    if (lang) wx.setStorageSync(LANG_KEY, lang);
    else wx.removeStorageSync(LANG_KEY);
  } catch (e) {
    /* 存不了就只在本次生效 */
  }
  return ui.setLocale(lang || savedLang());
}

module.exports = { LANG_KEY, savedLang, setLang };
