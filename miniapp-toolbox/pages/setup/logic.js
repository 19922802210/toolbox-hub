// 配置说明页纯逻辑：文案来自 config/demo.js，这里只负责组装界面数据
const demo = require('../../config/demo');

/** 生成页面数据。isDemo：当前是否演示模式；counts：演示数据条数 {sessions, images} */
function viewModel({ isDemo, lang = 'zh', counts = { sessions: 0, images: 0 } }) {
  const ui = demo.ui(lang);
  return {
    ui,
    modeText: isDemo ? ui.modeDemo : ui.modeReal,
    isDemo: !!isDemo,
    steps: ui.steps.map((text, i) => ({ no: i + 1, text })),
    hasDemoData: counts.sessions + counts.images > 0
  };
}

module.exports = { viewModel };
