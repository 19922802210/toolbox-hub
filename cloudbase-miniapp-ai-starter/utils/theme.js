// 主题解析与应用
const BG = { light: '#FFF7EE', dark: '#15110E' };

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
