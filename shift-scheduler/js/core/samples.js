/* 内置示例项目（纯逻辑，UMD）
 * 全部是虚构数据：人名用「张三、李四……」这类常见化名（英文界面用常见英文名），单位写「示例物业」。
 * 日期固定，保证截图、单测、命令行结果可复现；载入后可以在「周期」里改开始日期。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./model.js'));
  else root.ShiftSamples = factory(root.ShiftModel);
})(typeof self !== 'undefined' ? self : this, function (M) {
  'use strict';

  const NAMES = {
    'zh-CN': [
      '张三',
      '李四',
      '王五',
      '赵六',
      '钱七',
      '孙八',
      '周九',
      '吴十',
      '郑一',
      '冯二',
      '陈三',
      '褚四',
      '卫五',
      '蒋六',
      '沈七',
      '韩八',
      '杨九',
      '朱十',
      '秦一',
      '尤二'
    ],
    en: [
      'Alex',
      'Blake',
      'Casey',
      'Drew',
      'Emery',
      'Finley',
      'Gray',
      'Harper',
      'Indy',
      'Jordan',
      'Kai',
      'Logan',
      'Morgan',
      'Noel',
      'Oakley',
      'Parker',
      'Quinn',
      'Reese',
      'Sage',
      'Taylor'
    ]
  };

  const TEXT = {
    'zh-CN': {
      early: ['早班', '早'],
      late: ['中班', '中'],
      night: ['夜班', '夜'],
      day: '白班',
      nightCat: '夜班',
      fire: '消防证',
      lead: '领班',
      org: '示例物业',
      s1: '示例物业安保部 · 12 人 · 31 天',
      s1note: '三班倒，每班至少 1 名持消防证，夜班至少 1 名领班；含请假、只上白班、个人偏好。',
      s2: '人手不足示例 · 8 人 · 14 天',
      s2note: '1 月 8 日消防检查，早班临时要 4 人，同一天王五、赵六请假，人手不够，用来演示冲突诊断。',
      s3: '值班室三班倒 · 3 人 · 7 天（隐蔽冲突）',
      s3note:
        '每天早、中、夜各 1 人，夜班后至少休息 12 小时，每人夜班不超过 5 个。单看每条规则都没问题，合在一起排不出来。',
      perf: '性能测试 · 20 人 · 31 天'
    },
    en: {
      early: ['Early', 'E'],
      late: ['Late', 'L'],
      night: ['Night', 'N'],
      day: 'Day',
      nightCat: 'Night',
      fire: 'Fire safety',
      lead: 'Team lead',
      org: 'Example Property',
      s1: 'Example security team · 12 people · 31 days',
      s1note:
        'Three shifts a day. Every shift needs a fire-safety holder and every night shift a team lead. Includes leave, day-only staff and personal preferences.',
      s2: 'Understaffed example · 8 people · 14 days',
      s2note:
        'On Jan 8 a fire inspection needs 4 people on the early shift, while Casey and Drew are on leave. Used to demonstrate conflict diagnosis.',
      s3: 'Control room rotation · 3 people · 7 days (hidden conflict)',
      s3note:
        'One person per shift every day, at least 12 hours of rest after each shift, at most 5 night shifts each. Each rule looks fine on its own; together they cannot be met.',
      perf: 'Performance test · 20 people · 31 days'
    }
  };

  const LIST = [
    { id: 'security-12', feasible: true },
    { id: 'understaffed-8', feasible: false },
    { id: 'rest-conflict-3', feasible: false }
  ];

  function threeShifts(t, times) {
    return [
      {
        id: 's1',
        name: t.early[0],
        code: t.early[1],
        color: '#3b82f6',
        start: times[0][0],
        end: times[0][1],
        night: 'auto',
        category: t.day
      },
      {
        id: 's2',
        name: t.late[0],
        code: t.late[1],
        color: '#f59e0b',
        start: times[1][0],
        end: times[1][1],
        night: 'auto',
        category: t.day
      },
      {
        id: 's3',
        name: t.night[0],
        code: t.night[1],
        color: '#8b5cf6',
        start: times[2][0],
        end: times[2][1],
        night: 'auto',
        category: t.nightCat
      }
    ];
  }

  function person(id, name, extra) {
    return Object.assign(
      {
        id,
        name,
        skills: [],
        minShifts: null,
        maxShifts: null,
        maxConsecutive: null,
        maxNights: null,
        dayOnly: false,
        leave: [],
        wantShifts: [],
        avoidShifts: [],
        wantDates: [],
        avoidDates: [],
        note: ''
      },
      extra || {}
    );
  }

  function base(lang, sampleId, name, note) {
    return {
      format: M.FORMAT,
      version: M.SCHEMA_VERSION,
      meta: { name, org: TEXT[lang].org, note, sampleId },
      rules: M.clone(M.DEFAULT_RULES),
      weights: M.clone(M.DEFAULT_WEIGHTS),
      solver: { seed: 42, timeLimitSec: 20, effort: 'standard' },
      locks: {},
      plans: [],
      activePlanId: null
    };
  }

  const STD_TIMES = [
    ['07:00', '15:00'],
    ['15:00', '23:00'],
    ['23:00', '07:00']
  ];

  function security12(lang) {
    const t = TEXT[lang];
    const n = NAMES[lang];
    const p = base(lang, 'security-12', t.s1, t.s1note);
    p.period = { start: '2027-01-01', days: 31, weekendDays: [0, 6], holidays: ['2027-01-01'] };
    p.skills = [
      { id: 'k1', name: t.fire },
      { id: 'k2', name: t.lead }
    ];
    p.shifts = threeShifts(t, STD_TIMES);
    p.people = [
      person('p01', n[0], { skills: ['k1', 'k2'], leave: ['2027-01-12', '2027-01-13', '2027-01-14'] }),
      person('p02', n[1], { skills: ['k1'], leave: ['2027-01-20'], wantShifts: ['s1'] }),
      person('p03', n[2], { skills: ['k2'], maxNights: 6 }),
      person('p04', n[3], { skills: ['k1'], avoidShifts: ['s3'] }),
      person('p05', n[4], { dayOnly: true, note: lang === 'en' ? 'Day shifts only' : '只上白班' }),
      person('p06', n[5], { skills: ['k1', 'k2'], avoidDates: ['2027-01-25', '2027-01-26'] }),
      person('p07', n[6], { skills: ['k1'], wantDates: ['2027-01-16'] }),
      person('p08', n[7], { skills: ['k1'], leave: ['2027-01-05', '2027-01-06'] }),
      person('p09', n[8], { skills: ['k1', 'k2'] }),
      person('p10', n[9], { dayOnly: true, maxShifts: 12, note: lang === 'en' ? 'Part-time' : '兼职' }),
      person('p11', n[10], { skills: ['k1'] }),
      person('p12', n[11], { skills: ['k2'], wantShifts: ['s3'] })
    ];
    p.demand = {
      defaults: {
        workday: { s1: 2, s2: 2, s3: 2 },
        weekend: { s1: 2, s2: 2, s3: 2 },
        holiday: { s1: 2, s2: 2, s3: 2 }
      },
      overrides: {},
      skillRules: [
        { id: 'r1', shiftId: '*', skillId: 'k1', min: 1, scope: 'all', exceptDates: [] },
        { id: 'r2', shiftId: 's3', skillId: 'k2', min: 1, scope: 'all', exceptDates: [] }
      ]
    };
    p.rules.maxNights.value = 8;
    p.rules.shiftBounds.min = 12;
    p.rules.shiftBounds.max = 18;
    return M.normalizeProject(p);
  }

  function understaffed8(lang) {
    const t = TEXT[lang];
    const n = NAMES[lang];
    const p = base(lang, 'understaffed-8', t.s2, t.s2note);
    p.period = { start: '2027-01-04', days: 14, weekendDays: [0, 6], holidays: [] };
    p.skills = [{ id: 'k1', name: t.fire }];
    p.shifts = threeShifts(t, STD_TIMES);
    p.people = [
      person('p01', n[0], { skills: ['k1'] }),
      person('p02', n[1], { skills: ['k1'] }),
      person('p03', n[2], { skills: ['k1'], leave: ['2027-01-08'] }),
      person('p04', n[3], { leave: ['2027-01-08'] }),
      person('p05', n[4], { skills: ['k1'] }),
      person('p06', n[5]),
      person('p07', n[6]),
      person('p08', n[7], { dayOnly: true })
    ];
    p.demand = {
      defaults: {
        workday: { s1: 2, s2: 2, s3: 1 },
        weekend: { s1: 2, s2: 2, s3: 1 },
        holiday: { s1: 2, s2: 2, s3: 1 }
      },
      overrides: { '2027-01-08': { s1: 4 } },
      skillRules: [{ id: 'r1', shiftId: 's3', skillId: 'k1', min: 1, scope: 'all', exceptDates: [] }]
    };
    p.rules.maxNights.value = 5;
    return M.normalizeProject(p);
  }

  function restConflict3(lang) {
    const t = TEXT[lang];
    const n = NAMES[lang];
    const p = base(lang, 'rest-conflict-3', t.s3, t.s3note);
    p.period = { start: '2027-01-04', days: 7, weekendDays: [0, 6], holidays: [] };
    p.skills = [];
    p.shifts = threeShifts(t, [
      ['06:00', '14:00'],
      ['14:00', '22:00'],
      ['22:00', '06:00']
    ]);
    p.people = [person('p01', n[0]), person('p02', n[1]), person('p03', n[2])];
    p.demand = {
      defaults: {
        workday: { s1: 1, s2: 1, s3: 1 },
        weekend: { s1: 1, s2: 1, s3: 1 },
        holiday: { s1: 1, s2: 1, s3: 1 }
      },
      overrides: {},
      skillRules: []
    };
    p.rules.maxConsecutive.on = false;
    p.rules.maxNights.value = 5;
    return M.normalizeProject(p);
  }

  /** 20 人 × 31 天 × 3 班的典型规模（性能测试用，不在界面示例列表里） */
  function perf20(lang) {
    const t = TEXT[lang];
    const n = NAMES[lang];
    const p = base(lang, 'perf-20', t.perf, '');
    p.period = { start: '2027-01-01', days: 31, weekendDays: [0, 6], holidays: ['2027-01-01'] };
    p.skills = [
      { id: 'k1', name: t.fire },
      { id: 'k2', name: t.lead }
    ];
    p.shifts = threeShifts(t, STD_TIMES);
    p.people = n.map((name, i) => {
      const extra = {};
      if (i % 2 === 0) extra.skills = ['k1'];
      if (i % 4 === 1) extra.skills = ['k2'];
      if (i % 5 === 0) extra.skills = (extra.skills || []).concat(['k2']);
      if (i === 3 || i === 11) extra.dayOnly = true;
      if (i % 6 === 2)
        extra.leave = ['2027-01-' + String(8 + i).padStart(2, '0'), '2027-01-' + String(9 + i).padStart(2, '0')];
      if (i % 7 === 4) extra.avoidShifts = ['s3'];
      if (i % 9 === 5) extra.wantShifts = ['s1'];
      return person('p' + String(i + 1).padStart(2, '0'), name, extra);
    });
    p.demand = {
      defaults: {
        workday: { s1: 4, s2: 3, s3: 3 },
        weekend: { s1: 3, s2: 3, s3: 3 },
        holiday: { s1: 3, s2: 3, s3: 3 }
      },
      overrides: {},
      skillRules: [
        { id: 'r1', shiftId: '*', skillId: 'k1', min: 1, scope: 'all', exceptDates: [] },
        { id: 'r2', shiftId: 's3', skillId: 'k2', min: 1, scope: 'all', exceptDates: [] }
      ]
    };
    p.rules.maxNights.value = 7;
    p.rules.shiftBounds.max = 20;
    return M.normalizeProject(p);
  }

  const BUILDERS = {
    'security-12': security12,
    'understaffed-8': understaffed8,
    'rest-conflict-3': restConflict3,
    'perf-20': perf20
  };

  /**
   * 生成示例项目。
   * @param {string} id 示例 ID
   * @param {string} [lang] 'zh-CN' | 'en'
   * @returns {object|null}
   */
  function build(id, lang) {
    const fn = BUILDERS[id];
    if (!fn) return null;
    return fn(lang === 'en' ? 'en' : 'zh-CN');
  }

  /** 界面上列出的示例：{id, feasible, name, note} */
  function list(lang) {
    const l = lang === 'en' ? 'en' : 'zh-CN';
    return LIST.map((x) => {
      const p = build(x.id, l);
      return {
        id: x.id,
        feasible: x.feasible,
        name: p.meta.name,
        note: p.meta.note,
        people: p.people.length,
        days: p.period.days
      };
    });
  }

  return { build, list, NAMES, IDS: Object.keys(BUILDERS) };
});
