// 示例数据（只用于设计系统示例小程序）。人名、公司均为化名，遵守 docs/CONVENTIONS.md §7。
const MODULES = [
  {
    key: 'shift',
    name: '智能排班',
    icon: 'calendar-duo',
    tone: 'orange',
    desc: '一键生成本月排班，自动避开连续夜班',
    features: ['按岗位与技能自动分配', '调班申请与审批', '导出 Excel 打印']
  },
  {
    key: 'patrol',
    name: '安全巡检',
    icon: 'shield-duo',
    tone: 'green',
    desc: '离线打卡，异常拍照，自动汇总日报',
    features: ['断网也能记录', '异常项一键派单', '按区域统计完成率']
  },
  {
    key: 'ai',
    name: 'AI 助手',
    icon: 'sparkle-duo',
    tone: 'violet',
    desc: '写通知、改周报、做翻译',
    features: ['多种模型可选', '常用提示词收藏', '对话记录保存在本机']
  },
  {
    key: 'kb',
    name: '知识库',
    icon: 'book-duo',
    tone: 'blue',
    desc: '笔记、标签与全文检索',
    features: ['Markdown 笔记', '标签与收藏', '本机全文搜索']
  },
  {
    key: 'crm',
    name: '客户',
    icon: 'contacts-duo',
    tone: 'teal',
    desc: '客户档案与跟进记录',
    features: ['跟进提醒', '标签分组', '电话一键拨打']
  },
  {
    key: 'finance',
    name: '收支',
    icon: 'wallet-duo',
    tone: 'amber',
    desc: '记录物业费、租金与日常开销',
    features: ['按月汇总', '分类统计图', '导出明细']
  },
  {
    key: 'office',
    name: '物业办公',
    icon: 'buildings-duo',
    tone: 'slate',
    desc: '考勤、档案盒、夜间抽查',
    features: ['考勤汇总', '档案盒编号打印', '夜间抽查记录']
  },
  {
    key: 'tools',
    name: '工具箱',
    icon: 'toolbox-duo',
    tone: 'pink',
    desc: '时间戳、JSON、二维码等小工具',
    features: ['纯本地计算', '结果一键复制', '最近使用']
  },
  {
    key: 'notice',
    name: '通知公告',
    icon: 'megaphone-duo',
    tone: 'orange',
    desc: '起草与发布内部通知',
    features: ['模板填空', '一键复制到群']
  },
  {
    key: 'contract',
    name: '合同',
    icon: 'file-duo',
    tone: 'blue',
    desc: '合同到期提醒',
    features: ['到期前 30 天提醒', '附件归档']
  },
  {
    key: 'stock',
    name: '物料',
    icon: 'package-duo',
    tone: 'green',
    desc: '物料领用与库存',
    features: ['领用登记', '低库存提醒']
  },
  {
    key: 'data',
    name: '数据',
    icon: 'chart-duo',
    tone: 'violet',
    desc: '经营数据看板',
    features: ['营收趋势', '巡检完成率']
  }
];

const TODOS = [
  {
    id: 't1',
    title: '核对 12 月排班表',
    desc: '今天 18:00 前 · 张三提交',
    tag: '今天',
    tagTone: 'primary',
    done: false
  },
  { id: 't2', title: '夜间巡检 · B 区', desc: '李四 · 22:00', tag: '进行中', tagTone: 'info', done: false },
  {
    id: 't3',
    title: '示例公司 物业费到账确认',
    desc: '¥ 12,800 · 王五',
    tag: '已到账',
    tagTone: 'success',
    done: true
  },
  { id: 't4', title: '地下车库照明报修', desc: '待派单 · 赵六上报', tag: '紧急', tagTone: 'danger', done: false }
];

const STATS = [
  { label: '订单', value: '326' },
  { label: '客户', value: '58' },
  { label: '巡检完成', value: '96%' }
];

const PEOPLE = [
  {
    id: 'p1',
    name: '张三',
    role: '保安主管 · A 区',
    initial: '张',
    tone: 'orange',
    status: '在岗',
    statusTone: 'success'
  },
  { id: 'p2', name: '李四', role: '巡检员 · B 区', initial: '李', tone: 'blue', status: '夜班', statusTone: 'info' },
  {
    id: 'p3',
    name: '王五',
    role: '财务 · 示例公司',
    initial: '王',
    tone: 'violet',
    status: '调休',
    statusTone: 'warning'
  },
  {
    id: 'p4',
    name: '赵六',
    role: '维修工 · 地下车库',
    initial: '赵',
    tone: 'green',
    status: '外出',
    statusTone: 'primary'
  }
];

// 近 7 个月营收（元），最后一个就是本月；上月 114,288，环比 +12.4%
const REVENUE_TREND = [86200, 92400, 88900, 101300, 97600, 114288, 128460];

// 组件页的数据卡片：趋势按周，tone 对应颜色令牌
const KPIS = [
  {
    key: 'orders',
    label: '本周订单',
    value: '326',
    delta: '+8.2%',
    up: true,
    tone: 'primary',
    trend: [38, 42, 40, 47, 51, 49, 59]
  },
  {
    key: 'patrol',
    label: '巡检完成率',
    value: '96%',
    delta: '+3.1%',
    up: true,
    tone: 'success',
    trend: [88, 91, 90, 93, 92, 95, 96]
  }
];

module.exports = {
  MODULES,
  TODOS,
  STATS,
  PEOPLE,
  KPIS,
  REVENUE: REVENUE_TREND[REVENUE_TREND.length - 1],
  REVENUE_TREND
};
