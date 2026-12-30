// 中文文案：模型、工具、系统提示词预设、快捷提问、生图风格（config/*.js 用）
module.exports = {
  models: {
    'hy4-flash': { name: '混元 4 Flash', tag: '快', desc: '日常问答、改写、翻译，响应快' },
    hy4: { name: '混元 4', tag: '强', desc: '复杂分析、长文写作、需要更强推理时用' },
    dsFlash1214: { name: 'DeepSeek V4.1 Flash 1214', desc: 'V4.1 Flash 最新版，长任务与推理更强（三期起可用）' },
    dsFlash: { name: 'DeepSeek V4.1 Flash', desc: '代码与逻辑推理，中英文都稳' },
    dsFlash1017: { name: 'DeepSeek V4.1 Flash 1017', desc: '固定版本，结果更可复现' }
  },
  tools: {
    timestamp: { name: '时间戳转换', desc: '秒/毫秒与日期互转' },
    json: { name: 'JSON 格式化', desc: '格式化、压缩、校验' },
    wordcount: { name: '字数统计', desc: '字数、词数、行数' },
    textlines: { name: '去重排序', desc: '按行去重、排序' },
    case: { name: '大小写转换', desc: '大小写与命名风格' },
    url: { name: 'URL 编解码', desc: '网址编码与解码' },
    base64: { name: 'Base64', desc: '支持中文' },
    password: { name: '随机密码', desc: '可选长度和字符' },
    datediff: { name: '日期间隔', desc: '天数与工作日' },
    unit: { name: '单位换算', desc: '长度、重量、温度' },
    qrcode: { name: '二维码', desc: '文本生成二维码' }
  },
  presets: {
    general: {
      name: '通用助手',
      text: '你是一个靠谱的中文助手。回答先给结论，再给必要的步骤或理由，语言简洁，不编造不确定的事实；不确定时直接说明。'
    },
    office: {
      name: '办公文案',
      text: '你是一位资深的办公文案写手，擅长周报、通知、邮件、会议纪要。用语正式但不啰嗦，结构清晰，需要时用条目列出；信息不足时先列出需要补充的内容再动笔。'
    },
    reviewer: {
      name: '文字审校',
      text: '你是一位细致的文字审校。检查用户提供的文本是否有错别字、病句、前后矛盾和表达不清之处，逐条指出位置、原因和修改建议，最后给出一份修订后的完整文本。不要改变原意。'
    },
    translator: {
      name: '翻译官',
      text: '你是专业翻译。用户给中文就译成英文，给其他语言就译成中文；保持原文的语气和格式，只输出译文，必要时在末尾用一行括号注明有歧义的词。'
    },
    coder: {
      name: '代码助手',
      text: '你是一位资深工程师。先说明思路，再给出可运行的代码并放进代码块，注明语言；指出常见坑和边界情况；不确定的 API 要说明需要查官方文档。'
    }
  },
  chips: {
    weekly: { label: '写周报', text: '帮我写一份周报，本周完成的事情有：' },
    notice: { label: '改通知', text: '请把下面这段通知改得更正式、简洁：\n' },
    translate: { label: '翻译', text: '请翻译下面的内容：\n' },
    title: { label: '起标题', text: '请为下面的内容起 5 个吸引人的标题：\n' },
    polish: { label: '润色', text: '请润色下面这段文字，保持原意，让表达更通顺：\n' },
    summary: { label: '总结要点', text: '请用 3 到 5 条要点总结下面的内容：\n' },
    mail: { label: '写邮件', text: '帮我写一封商务邮件，收件人是张三，目的是：' },
    minutes: { label: '会议纪要', text: '请把下面的会议记录整理成会议纪要（议题、结论、待办）：\n' }
  },
  styles: {
    photo: { name: '写实', words: '写实摄影风格，自然光，细节清晰' },
    illust: { name: '插画', words: '扁平插画风格，色彩明快' },
    poster: { name: '海报', words: '海报设计风格，构图醒目，留出标题位置' },
    guofeng: { name: '国风', words: '中国风，水墨与工笔结合' },
    cyber: { name: '赛博朋克', words: '赛博朋克风格，霓虹灯光' },
    water: { name: '水彩', words: '水彩画风格，柔和晕染' },
    render3d: { name: '3D 渲染', words: '3D 渲染风格，柔和打光' },
    pixel: { name: '像素风', words: '像素艺术风格' }
  }
};
