// 二维码（纯函数）：用 utils/qrcode.js（qrcode-generator 1.4.4，MIT）生成矩阵，页面负责画到 canvas
const qrcode = require('../../../utils/qrcode');

// 库默认按单字节处理，中文会乱码；必须改成 UTF-8（spec-review #6）
qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];

const { t } = require('../../../utils/i18n');

// 名称按界面语言取词（locales 的 tool_qrcode 分区）
const levelItem = (id) => ({
  id,
  get name() {
    return t('tool_qrcode.level' + id);
  }
});
const LEVELS = [levelItem('L'), levelItem('M'), levelItem('Q'), levelItem('H')];
const levelRows = () => LEVELS.map((l) => ({ id: l.id, name: l.name }));
const LONG_TEXT = 1000; // 超过这个字符数给出提示

// 文本过长的提示（不阻止生成）
function lengthWarning(text) {
  const n = Array.from(String(text || '')).length;
  return n > LONG_TEXT ? t('tool_qrcode.long', { n, max: LONG_TEXT }) : '';
}

// 生成矩阵：{ ok, size, modules(二维布尔数组), version }
function makeMatrix(text, level = 'M') {
  const s = String(text == null ? '' : text);
  if (!s.trim()) return { ok: false, message: t('tool_qrcode.empty') };
  const lv = LEVELS.some((l) => l.id === level) ? level : 'M';
  try {
    const qr = qrcode(0, lv); // 0 = 自动选择版本
    qr.addData(s);
    qr.make();
    const size = qr.getModuleCount();
    const modules = [];
    for (let r = 0; r < size; r += 1) {
      const row = [];
      for (let c = 0; c < size; c += 1) row.push(qr.isDark(r, c));
      modules.push(row);
    }
    return { ok: true, size, modules, version: (size - 17) / 4, warning: lengthWarning(s) };
  } catch (e) {
    return { ok: false, message: t('tool_qrcode.tooLong') };
  }
}

// 计算在 canvasPx 像素的正方形里怎么画：留 4 格白边，格子取整数像素以保持边缘清晰
function layout(size, canvasPx, quiet = 4) {
  const cell = Math.max(1, Math.floor(canvasPx / (size + quiet * 2)));
  const used = cell * size;
  const offset = Math.floor((canvasPx - used) / 2);
  return { cell, offset, used };
}

// 把矩阵转成要填充的矩形列表 [x, y, w, h]；同一行连续的黑格合并，减少绘制次数
function darkRects(modules, canvasPx, quiet = 4) {
  const size = modules.length;
  const { cell, offset } = layout(size, canvasPx, quiet);
  const rects = [];
  for (let r = 0; r < size; r += 1) {
    let c = 0;
    while (c < size) {
      if (!modules[r][c]) {
        c += 1;
        continue;
      }
      let end = c;
      while (end + 1 < size && modules[r][end + 1]) end += 1;
      rects.push([offset + c * cell, offset + r * cell, (end - c + 1) * cell, cell]);
      c = end + 1;
    }
  }
  return rects;
}

module.exports = { levelRows, LEVELS, LONG_TEXT, lengthWarning, makeMatrix, layout, darkRects };
