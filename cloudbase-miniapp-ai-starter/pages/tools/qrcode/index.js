// 二维码：文本 -> 矩阵（logic）-> canvas 2d 绘制 -> 可保存到相册
const { createPage } = require('../../../utils/page');
const { storage } = require('../../../utils/storage');
const tools = require('../logic');
const L = require('./logic');
const { t } = require('../../../utils/i18n');

const CANVAS_PX = 600; // 画布内部像素，保存的图片也是这个尺寸

// 取 canvas 2d 节点
function getCanvasNode(page) {
  return new Promise((resolve, reject) => {
    page
      .createSelectorQuery()
      .select('#qr')
      .fields({ node: true })
      .exec((res) => {
        if (res && res[0] && res[0].node) resolve(res[0].node);
        else reject(new Error(t('tool_qrcode.noCanvas')));
      });
  });
}

// 把画布导出为临时图片文件
function exportImage(canvas) {
  return new Promise((resolve, reject) => {
    wx.canvasToTempFilePath({ canvas, success: (res) => resolve(res.tempFilePath), fail: reject });
  });
}

function saveToAlbum(filePath) {
  return new Promise((resolve, reject) => {
    wx.saveImageToPhotosAlbum({ filePath, success: resolve, fail: reject });
  });
}

createPage({
  i18n: ['tl', 'tool_qrcode'],
  navTitleKey: 'tools.qrcode.name',
  data: {
    input: '',
    level: 'M',
    levels: [],
    hasQr: false,
    error: '',
    warning: '',
    info: ''
  },

  onLoad() {
    storage.pushRecent(tools.recentEntry('qrcode'));
  },

  // 纠错等级名称随语言变化（onLoad 时 createPage 也会调用一次）
  onLangChange() {
    this.setData({ levels: L.levelRows() });
  },

  onInput(e) {
    this.setData({ input: e.detail.value });
  },

  // 换纠错等级：已有二维码时立即重画
  onPickLevel(e) {
    this.setData({ level: e.currentTarget.dataset.id });
    if (this.data.hasQr && this.data.input.trim()) return this.onMake();
    return undefined;
  },

  // 生成并绘制
  onMake() {
    return this.$lock('make', async () => {
      const r = L.makeMatrix(this.data.input, this.data.level);
      if (!r.ok) {
        this.setData({ error: r.message, warning: '', info: '', hasQr: false });
        await this.clearCanvas();
        return;
      }
      try {
        const canvas = await getCanvasNode(this);
        canvas.width = CANVAS_PX;
        canvas.height = CANVAS_PX;
        const ctx = canvas.getContext('2d');
        // 无论深浅主题，二维码都是白底黑码，保证能被扫出
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, CANVAS_PX, CANVAS_PX);
        ctx.fillStyle = '#000000';
        L.darkRects(r.modules, CANVAS_PX).forEach(([x, y, w, h]) => ctx.fillRect(x, y, w, h));
        this.setData({
          error: '',
          warning: r.warning,
          hasQr: true,
          info: t('tool_qrcode.info', { v: r.version, s: r.size })
        });
      } catch (e) {
        this.setData({ error: t('tool_qrcode.canvasNotReady'), hasQr: false });
      }
    });
  },

  // 清掉旧画面，避免显示上一次的二维码
  async clearCanvas() {
    try {
      const canvas = await getCanvasNode(this);
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    } catch (e) {
      // 画布不可用时无需处理，hasQr 已为 false，画布不会显示
    }
  },

  // 保存到相册；没有权限时引导去设置
  onSave() {
    if (!this.data.hasQr) {
      this.$toast(t('tool_qrcode.makeFirst'), 'warn');
      return undefined;
    }
    return this.$lock('save', async () => {
      try {
        const canvas = await getCanvasNode(this);
        const file = await exportImage(canvas);
        await saveToAlbum(file);
        this.$toast(t('tool_qrcode.saved'), 'success');
      } catch (e) {
        const msg = String((e && e.errMsg) || (e && e.message) || '');
        if (/cancel/i.test(msg)) return; // 用户自己取消
        if (/auth/i.test(msg)) {
          const go = await this.$confirm({
            title: t('tool_qrcode.permTitle'),
            content: t('tool_qrcode.permBody'),
            confirmText: t('tool_qrcode.goSettings')
          });
          if (go) wx.openSetting({});
          return;
        }
        this.$toast(t('tool_qrcode.saveFailed'), 'error');
      }
    });
  },

  // 复制当前输入的原文
  onCopy() {
    if (!this.data.input.trim()) {
      this.$toast(t('tool_qrcode.copyEmpty'), 'warn');
      return undefined;
    }
    return this.$lock('copy', () => this.$copy(this.data.input, t('tool_qrcode.contentCopied')));
  },

  onClear() {
    this.setData({ input: '', error: '', warning: '', info: '', hasQr: false });
    return this.clearCanvas();
  }
});
