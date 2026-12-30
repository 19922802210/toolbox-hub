// 主题解析与应用
// 页面底色，和 styles/theme.wxss 的 --bg 一致（design-system 的 --c-bg-page）
const BG = { light: '#F6F4F1', dark: '#121010' };

function resolve(pref, systemTheme) {
  if (pref === 'light' || pref === 'dark') return pref;
  return systemTheme === 'dark' ? 'dark' : 'light';
}

function systemTheme() {
  try {
    const info = wx.getAppBaseInfo ? wx.getAppBaseInfo() : wx.getSystemInfoSync();
    return info.theme || 'light';
  } catch (e) {
    return 'light';
  }
}

function apply(theme) {
  const bg = BG[theme] || BG.light;
  const noop = () => {};
  if (wx.setNavigationBarColor)
    wx.setNavigationBarColor({ frontColor: theme === 'dark' ? '#ffffff' : '#000000', backgroundColor: bg, fail: noop });
  if (wx.setBackgroundColor)
    wx.setBackgroundColor({ backgroundColor: bg, backgroundColorTop: bg, backgroundColorBottom: bg, fail: noop });
  if (wx.setBackgroundTextStyle)
    wx.setBackgroundTextStyle({ textStyle: theme === 'dark' ? 'light' : 'dark', fail: noop });
}

module.exports = { resolve, systemTheme, apply };
