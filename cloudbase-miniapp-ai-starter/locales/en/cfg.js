// English strings: models, tools, system prompt presets, quick prompts, image styles (used by config/*.js)
module.exports = {
  models: {
    'hy4-flash': {
      name: 'Hunyuan 4 Flash',
      tag: 'Fast',
      desc: 'Everyday Q&A, rewriting and translation, quick replies'
    },
    hy4: {
      name: 'Hunyuan 4',
      tag: 'Strong',
      desc: 'Complex analysis, long-form writing, tasks that need stronger reasoning'
    },
    dsFlash1214: {
      name: 'DeepSeek V4.1 Flash 1214',
      desc: 'Latest V4.1 Flash, stronger on long tasks and reasoning (from phase 3)'
    },
    dsFlash: { name: 'DeepSeek V4.1 Flash', desc: 'Code and logical reasoning, solid in Chinese and English' },
    dsFlash1017: { name: 'DeepSeek V4.1 Flash 1017', desc: 'Pinned version, more reproducible results' }
  },
  tools: {
    timestamp: { name: 'Timestamp converter', desc: 'Seconds/milliseconds to date and back' },
    json: { name: 'JSON formatter', desc: 'Format, minify, validate' },
    wordcount: { name: 'Word counter', desc: 'Characters, words, lines' },
    textlines: { name: 'Dedupe & sort lines', desc: 'Remove duplicates and sort by line' },
    case: { name: 'Case converter', desc: 'Letter case and naming styles' },
    url: { name: 'URL encode/decode', desc: 'Encode and decode URLs' },
    base64: { name: 'Base64', desc: 'Works with Chinese and emoji' },
    password: { name: 'Password generator', desc: 'Pick length and character types' },
    datediff: { name: 'Date difference', desc: 'Days and working days' },
    unit: { name: 'Unit converter', desc: 'Length, weight, temperature' },
    qrcode: { name: 'QR code', desc: 'Turn text into a QR code' }
  },
  presets: {
    general: {
      name: 'General assistant',
      text: 'You are a reliable assistant. Reply in English. Give the conclusion first, then the steps or reasons that are needed. Keep the language concise, never invent facts you are unsure about, and say so when you are not sure.'
    },
    office: {
      name: 'Office writing',
      text: 'You are a senior office copywriter, skilled at weekly reports, notices, emails and meeting minutes. Reply in English. Use a formal but tight tone and a clear structure, with bullet points where useful. If information is missing, list what is needed before you start writing.'
    },
    reviewer: {
      name: 'Proofreader',
      text: 'You are a careful proofreader. Reply in English. Check the text the user provides for typos, grammar errors, contradictions and unclear wording. For each issue give the location, the reason and a suggested fix, then give a complete revised text at the end. Do not change the original meaning.'
    },
    translator: {
      name: 'Translator',
      text: 'You are a professional translator. If the user gives Chinese, translate it into English; if the user gives any other language, translate it into Chinese. Keep the tone and format of the original and output only the translation. Where a word is ambiguous, add one line in parentheses at the end.'
    },
    coder: {
      name: 'Code helper',
      text: 'You are a senior engineer. Reply in English. Explain the approach first, then give runnable code in a code block with the language noted. Point out common pitfalls and edge cases. If you are unsure about an API, say the official docs should be checked.'
    }
  },
  chips: {
    weekly: { label: 'Weekly report', text: 'Help me write a weekly report. What I finished this week:' },
    notice: { label: 'Rewrite notice', text: 'Please rewrite the following notice to be more formal and concise:\n' },
    translate: { label: 'Translate', text: 'Please translate the following:\n' },
    title: { label: 'Write titles', text: 'Please write 5 catchy titles for the following content:\n' },
    polish: {
      label: 'Polish',
      text: 'Please polish the following text. Keep the meaning and make it read more smoothly:\n'
    },
    summary: { label: 'Key points', text: 'Please summarize the following in 3 to 5 key points:\n' },
    mail: {
      label: 'Write email',
      text: 'Help me write a business email. The recipient is Zhang San and the purpose is:'
    },
    minutes: {
      label: 'Meeting minutes',
      text: 'Please turn the following meeting notes into minutes (topics, conclusions, action items):\n'
    }
  },
  styles: {
    photo: { name: 'Photo', words: 'realistic photography style, natural light, sharp details' },
    illust: { name: 'Illustration', words: 'flat illustration style, bright colors' },
    poster: { name: 'Poster', words: 'poster design style, striking composition, space left for a title' },
    guofeng: { name: 'Chinese style', words: 'Chinese style, ink wash combined with fine-line painting' },
    cyber: { name: 'Cyberpunk', words: 'cyberpunk style, neon lighting' },
    water: { name: 'Watercolor', words: 'watercolor style, soft blended washes' },
    render3d: { name: '3D render', words: '3D render style, soft lighting' },
    pixel: { name: 'Pixel art', words: 'pixel art style' }
  }
};
