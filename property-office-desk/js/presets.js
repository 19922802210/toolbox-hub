/**
 * 场景预设：商场安全部、写字楼物业、小区物业、保洁班组。
 * 每套预设给出中文和英文两份内容（单位名称、班次、抽查点位、时间段、打印表头模板等），
 * 首次设置向导和「设置 → 套用预设」按当前界面语言取用。名称全部是虚构示例。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PMPresets = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** 班次颜色（浅色底，配深色字对比度 ≥ 7:1） */
  const COLOR = {
    day: '#fcd34d',
    middle: '#fdba74',
    late: '#c4b5fd',
    night: '#a5b4fc',
    standby: '#93c5fd',
    rest: '#86efac',
    leave: '#fca5a5'
  };

  const TEMPLATES = {
    'zh-CN': {
      schedule: '{org} {dept} {year} 年 {month} 月排班表',
      attendance: '{org} {dept} {year} 年 {month} 月考勤统计表',
      inspection: '{org} {dept} {inspection}表（{date}）',
      issues: '{org} {dept} {year} 年 {month} 月{inspection}异常汇总',
      boxes: '{org} {dept} 档案盒台账（{date}）'
    },
    en: {
      schedule: '{org} {dept} Duty Roster {year}-{month}',
      attendance: '{org} {dept} Attendance {year}-{month}',
      inspection: '{org} {dept} {inspection} Sheet {date}',
      issues: '{org} {dept} {inspection} Issues {year}-{month}',
      boxes: '{org} {dept} Archive Box Register {date}'
    }
  };

  const SIGNERS = { 'zh-CN': ['制表人', '审核人'], en: ['Prepared by', 'Reviewed by'] };

  function shift(id, name, short, color, kind) {
    return { id: id, name: name, short: short, color: color, kind: kind };
  }

  const BASE_SHIFTS = {
    'zh-CN': {
      day: shift('sw', '白班', '白', COLOR.day, 'work'),
      early: shift('se', '早班', '早', COLOR.day, 'work'),
      middle: shift('sm', '中班', '中', COLOR.middle, 'work'),
      late: shift('sv', '晚班', '晚', COLOR.late, 'work'),
      night: shift('sn', '夜班', '夜', COLOR.night, 'night'),
      standby: shift('sb', '备勤', '备', COLOR.standby, 'work'),
      rest: shift('sr', '休息', '休', COLOR.rest, 'rest'),
      leave: shift('sl', '请假', '假', COLOR.leave, 'leave')
    },
    en: {
      day: shift('sw', 'Day', 'D', COLOR.day, 'work'),
      early: shift('se', 'Early', 'E', COLOR.day, 'work'),
      middle: shift('sm', 'Middle', 'M', COLOR.middle, 'work'),
      late: shift('sv', 'Late', 'Lt', COLOR.late, 'work'),
      night: shift('sn', 'Night', 'N', COLOR.night, 'night'),
      standby: shift('sb', 'Standby', 'S', COLOR.standby, 'work'),
      rest: shift('sr', 'Off', 'O', COLOR.rest, 'rest'),
      leave: shift('sl', 'Leave', 'L', COLOR.leave, 'leave')
    }
  };

  /**
   * 预设定义。shifts 用 BASE_SHIFTS 的键；demoCycle 为演示数据的轮换序列（班次 id）。
   */
  const DEFS = [
    {
      id: 'mall-security',
      shifts: ['day', 'night', 'rest', 'leave'],
      demoCycle: ['sw', 'sw', 'sn', 'sr'],
      loanDays: 14,
      nightCutoff: 6,
      text: {
        'zh-CN': {
          label: '商场安全部',
          desc: '白班 / 夜班 / 休息 / 请假，夜间抽查跨夜（凌晨 6 点前算前一天）',
          orgName: '示例广场',
          deptName: '安全部',
          inspectionTitle: '夜间抽查',
          points: ['东门岗亭', '地下车库入口', '负一层配电房', '三层消防通道', '屋顶天台'],
          slots: ['22:00-23:00', '00:00-01:00', '02:00-03:00', '04:00-05:00']
        },
        en: {
          label: 'Mall security team',
          desc: 'Day / Night / Off / Leave; night checks run past midnight (before 06:00 counts as the previous day)',
          orgName: 'Sample Plaza',
          deptName: 'Security',
          inspectionTitle: 'Night Check',
          points: ['East gate booth', 'Car park entrance', 'B1 switch room', '3F fire exit', 'Rooftop'],
          slots: ['22:00-23:00', '00:00-01:00', '02:00-03:00', '04:00-05:00']
        }
      }
    },
    {
      id: 'office-building',
      shifts: ['early', 'middle', 'night', 'rest', 'leave'],
      demoCycle: ['se', 'se', 'sm', 'sm', 'sn', 'sr', 'sr'],
      loanDays: 7,
      nightCutoff: 6,
      text: {
        'zh-CN': {
          label: '写字楼物业',
          desc: '早班 / 中班 / 夜班，夜间巡查大堂、机房、车库',
          orgName: '示例物业',
          deptName: '写字楼服务中心',
          inspectionTitle: '夜间巡查',
          points: ['一楼大堂', '电梯机房', '地下车库', '消防控制室', '楼顶天台'],
          slots: ['20:00-21:00', '23:00-24:00', '02:00-03:00', '05:00-06:00']
        },
        en: {
          label: 'Office building',
          desc: 'Early / Middle / Night shifts; night patrol of lobby, plant rooms and car park',
          orgName: 'Sample Property',
          deptName: 'Office Tower Service Center',
          inspectionTitle: 'Night Patrol',
          points: ['Ground floor lobby', 'Lift machine room', 'Car park', 'Fire control room', 'Roof'],
          slots: ['20:00-21:00', '23:00-24:00', '02:00-03:00', '05:00-06:00']
        }
      }
    },
    {
      id: 'residential',
      shifts: ['day', 'night', 'standby', 'rest', 'leave'],
      demoCycle: ['sw', 'sw', 'sn', 'sn', 'sr', 'sb'],
      loanDays: 14,
      nightCutoff: 6,
      text: {
        'zh-CN': {
          label: '小区物业',
          desc: '白班 / 夜班 / 备勤，夜间巡查门岗、车库、配电房',
          orgName: '示例物业',
          deptName: '秩序维护部',
          inspectionTitle: '夜间巡查',
          points: ['小区北门', '小区南门', '地下车库', '配电房', '监控室'],
          slots: ['22:00-23:00', '00:00-01:00', '02:00-03:00', '04:00-05:00']
        },
        en: {
          label: 'Residential community',
          desc: 'Day / Night / Standby; night patrol of gates, car park and switch room',
          orgName: 'Sample Property',
          deptName: 'Community Safety Team',
          inspectionTitle: 'Night Patrol',
          points: ['North gate', 'South gate', 'Car park', 'Switch room', 'CCTV room'],
          slots: ['22:00-23:00', '00:00-01:00', '02:00-03:00', '04:00-05:00']
        }
      }
    },
    {
      id: 'cleaning',
      shifts: ['early', 'late', 'rest', 'leave'],
      demoCycle: ['se', 'se', 'sv', 'sv', 'sr'],
      loanDays: 7,
      nightCutoff: 0,
      text: {
        'zh-CN': {
          label: '保洁班组',
          desc: '早班 / 晚班，白天按时段检查公共区域保洁',
          orgName: '示例公司',
          deptName: '保洁班组',
          inspectionTitle: '保洁检查',
          points: ['一楼大堂', '公共卫生间', '电梯轿厢', '楼梯间', '垃圾房'],
          slots: ['08:00', '11:00', '14:00', '17:00']
        },
        en: {
          label: 'Cleaning crew',
          desc: 'Early / Late shifts; daytime checks of public areas at set times',
          orgName: 'Sample Company',
          deptName: 'Cleaning Crew',
          inspectionTitle: 'Cleaning Check',
          points: ['Ground floor lobby', 'Public restrooms', 'Lift cars', 'Stairwells', 'Refuse room'],
          slots: ['08:00', '11:00', '14:00', '17:00']
        }
      }
    }
  ];

  const LANGS = ['zh-CN', 'en'];
  const DEFAULT_ID = 'mall-security';

  function pickLang(lang) {
    return LANGS.indexOf(lang) >= 0 ? lang : 'zh-CN';
  }

  function find(id) {
    return (
      DEFS.find(function (d) {
        return d.id === id;
      }) || DEFS[0]
    );
  }

  /**
   * 取某套预设在某种语言下的完整内容。
   * @returns {{id: string, label: string, desc: string, settings: object, shiftTypes: object[], points: string[], slots: string[], demoCycle: string[]}}
   */
  function get(id, lang) {
    const def = find(id);
    const l = pickLang(lang);
    const tx = def.text[l];
    return {
      id: def.id,
      label: tx.label,
      desc: tx.desc,
      settings: {
        preset: def.id,
        orgName: tx.orgName,
        deptName: tx.deptName,
        appTitle: '',
        inspectionTitle: tx.inspectionTitle,
        templates: Object.assign({}, TEMPLATES[l]),
        signers: SIGNERS[l].slice(),
        showSigners: true,
        loanDays: def.loanDays,
        nightCutoff: def.nightCutoff
      },
      shiftTypes: def.shifts.map(function (k) {
        return Object.assign({}, BASE_SHIFTS[l][k]);
      }),
      points: tx.points.slice(),
      slots: tx.slots.slice(),
      demoCycle: def.demoCycle.slice()
    };
  }

  function list(lang) {
    return DEFS.map(function (d) {
      const tx = d.text[pickLang(lang)];
      return { id: d.id, label: tx.label, desc: tx.desc };
    });
  }

  /**
   * 抽查模块名称如果是某套预设的默认名称（任何语言），返回它在 lang 下的写法；否则返回 null。
   * 例如「夜间抽查」在英文界面显示为「Night Check」；用户自己改过的名称不变。
   */
  function inspectionTitleIn(title, lang) {
    const l = pickLang(lang);
    for (let i = 0; i < DEFS.length; i++) {
      const tx = DEFS[i].text;
      if (
        LANGS.some(function (x) {
          return tx[x].inspectionTitle === title;
        })
      )
        return tx[l].inspectionTitle;
    }
    return null;
  }

  /** 演示人员：常见化名（英文界面用拼音） */
  const DEMO_STAFF = {
    'zh-CN': ['张三', '李四', '王五', '赵六', '钱七', '孙八'],
    en: ['Zhang San', 'Li Si', 'Wang Wu', 'Zhao Liu', 'Qian Qi', 'Sun Ba']
  };

  return {
    LANGS: LANGS,
    DEFAULT_ID: DEFAULT_ID,
    IDS: DEFS.map(function (d) {
      return d.id;
    }),
    TEMPLATES: TEMPLATES,
    SIGNERS: SIGNERS,
    DEMO_STAFF: DEMO_STAFF,
    get: get,
    list: list,
    pickLang: pickLang,
    inspectionTitleIn: inspectionTitleIn
  };
});
