// 复制到剪贴板（成功时微信会自带「内容已复制」提示）
function copy(text) {
  return new Promise((resolve) => {
    wx.setClipboardData({ data: String(text), success: () => resolve(true), fail: () => resolve(false) });
  });
}

module.exports = { copy };
