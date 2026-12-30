// 演示回复（本地预置，不调用任何 AI 接口）。人名、公司均为化名。
// Canned demo replies (local only, no AI calls). Names and companies are placeholders.
module.exports = {
  zh: {
    welcome: [
      { t: 'p', s: '你好，我是演示模式下的 AI 助手。可以试试下面的快捷提问，或者直接输入。' },
      { t: 'p', s: '回复都是本地预置的示例，用来展示对话界面的样子。' }
    ],
    weekly: [
      { t: 'h', s: '本周完成' },
      { t: 'li', s: '核对 12 月排班表，调整张三、李四的夜班' },
      { t: 'li', s: 'B 区夜间巡检 7 次，异常 1 项已派单' },
      { t: 'h', s: '下周计划' },
      { t: 'li', s: '地下车库照明维修验收' },
      { t: 'li', s: '整理示例公司物业费到账记录' }
    ],
    notice: [
      { t: 'h', s: '关于地下车库照明维修的通知' },
      {
        t: 'p',
        s: '各位业主：地下车库 B2 层照明将于本周六 9:00–12:00 维修，期间请注意行车安全。给您带来不便，敬请谅解。'
      },
      { t: 'p', s: '示例物业 · 12 月 30 日' }
    ],
    translate: [
      { t: 'p', s: '“Please keep the fire exit clear at all times.”' },
      { t: 'p', s: '请始终保持消防通道畅通。' }
    ],
    title: [
      { t: 'li', s: '一图看懂：本周巡检完成率 96%' },
      { t: 'li', s: '车库照明焕新，周六上午暂停使用' },
      { t: 'li', s: '年末排班已出，请各位查收' }
    ],
    fallback: [
      { t: 'p', s: '（演示模式）这是一条预置回复。接入真实模型后，这里会显示 AI 的回答。' },
      { t: 'code', s: 'config.js → envId: "你的环境 ID"' }
    ]
  },
  en: {
    welcome: [
      { t: 'p', s: "Hi, I'm the AI assistant in demo mode. Try a quick prompt below, or type your own." },
      { t: 'p', s: 'Replies are local samples that show what the chat screen looks like.' }
    ],
    weekly: [
      { t: 'h', s: 'Done this week' },
      { t: 'li', s: 'Reviewed the December shift plan and moved night shifts for Zhang San and Li Si' },
      { t: 'li', s: '7 night patrols in Zone B; 1 issue dispatched' },
      { t: 'h', s: 'Next week' },
      { t: 'li', s: 'Sign off the basement parking lighting repair' },
      { t: 'li', s: 'Reconcile Example Co. property fee payments' }
    ],
    notice: [
      { t: 'h', s: 'Notice: basement parking lighting repair' },
      {
        t: 'p',
        s: 'Dear residents: the lights on basement level B2 will be repaired this Saturday from 9:00 to 12:00. Please drive carefully while the work is going on. We apologize for the inconvenience.'
      },
      { t: 'p', s: 'Example Property · Dec 30' }
    ],
    translate: [
      { t: 'p', s: '“请始终保持消防通道畅通。”' },
      { t: 'p', s: 'Please keep the fire exit clear at all times.' }
    ],
    title: [
      { t: 'li', s: 'At a glance: 96% patrol completion this week' },
      { t: 'li', s: 'New parking lights; closed Saturday morning' },
      { t: 'li', s: 'The year-end shift plan is out: please check yours' }
    ],
    fallback: [
      { t: 'p', s: '(Demo mode) This is a canned reply. Once a real model is connected, its answer appears here.' },
      { t: 'code', s: 'config.js → envId: "your-env-id"' }
    ]
  }
};
