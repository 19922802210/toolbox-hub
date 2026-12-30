/**
 * 数值配置（balance）：游戏里所有可调的数字都集中在这里，改数值不用改代码。
 *
 * 约定：
 * - 金额单位：元；面积：㎡；租金：元/㎡/月；概率：0~1；指数类指标：0~100。
 * - 文档 docs/game-design.md 的参数表、事件表由 tools/docs.js 从本文件生成，游戏内帮助页也直接读本文件。
 * - PARAM_DOCS 列出文档化参数及其建议取值范围，单测会检查当前值都在范围内。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MallBalance = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const BALANCE = {
    meta: { version: 1 },

    game: {
      months: 36, // 一局 36 个月
      startCalMonth: 1, // 第 1 个月是 1 月
      maxEventsPerMonth: 3, // 每月最多触发的随机事件数（重大事故不受限）
      passScore: 60, // 过关线
      grades: [
        ['S', 88],
        ['A', 76],
        ['B', 60],
        ['C', 45],
        ['D', 0]
      ]
    },

    // 难度：影响初始条件、成本和事件概率
    difficulty: {
      easy: {
        cash: 3600000,
        ownerBase: 385000,
        wtpMul: 1.06,
        salesMul: 1.04,
        badEventMul: 0.75,
        goodEventMul: 1.2,
        accidentMul: 0.7,
        equipStart: [70, 90],
        occupancyStart: 0.72,
        anchorsStart: 2,
        repStart: 58,
        competitionStart: 0,
        loanLimit: 3000000,
        loanRate: 0.048,
        costMul: 0.95,
        profitTarget: 7000000
      },
      standard: {
        cash: 3000000,
        ownerBase: 400000,
        wtpMul: 1,
        salesMul: 1,
        badEventMul: 1,
        goodEventMul: 1,
        accidentMul: 1,
        equipStart: [58, 82],
        occupancyStart: 0.62,
        anchorsStart: 1,
        repStart: 50,
        competitionStart: 0,
        loanLimit: 2000000,
        loanRate: 0.06,
        costMul: 1,
        profitTarget: 5000000
      },
      hard: {
        cash: 2600000,
        ownerBase: 415000,
        wtpMul: 0.97,
        salesMul: 0.96,
        badEventMul: 1.3,
        goodEventMul: 0.85,
        accidentMul: 1.35,
        equipStart: [45, 72],
        occupancyStart: 0.56,
        anchorsStart: 1,
        repStart: 42,
        competitionStart: 0.04,
        loanLimit: 1500000,
        loanRate: 0.072,
        costMul: 1.06,
        profitTarget: 3500000
      }
    },

    // 开局选项：初始资金倍数、客流条件（商圈热度）倍数
    funds: { low: 0.7, mid: 1, high: 1.4 },
    trafficCond: { cold: 0.88, normal: 1, hot: 1.12 },

    calendar: {
      // 1~12 月的客流季节系数：2 月春节、5 月五一、10 月国庆、12 月元旦圣诞
      trafficSeason: [1.05, 1.2, 0.86, 0.9, 1.04, 0.94, 1.03, 1.06, 0.93, 1.1, 0.96, 1.08],
      // 1~12 月的能耗季节系数：夏季制冷、冬季采暖
      energySeason: [1.15, 1.1, 0.92, 0.85, 0.95, 1.15, 1.32, 1.32, 1.05, 0.9, 0.95, 1.1],
      holidays: [2, 5, 10, 12],
      rainyMonths: [4, 5, 6, 7, 8, 9],
      hotMonths: [6, 7, 8],
      coldMonths: [12, 1, 2]
    },

    mall: {
      floors: ['3F', '2F', '1F', 'B1'],
      floorRent: { B1: 0.9, '1F': 1.25, '2F': 1, '3F': 0.85 },
      floorSales: { B1: 0.95, '1F': 1.2, '2F': 1, '3F': 0.9 },
      gridCols: 8,
      gridRows: 3,
      // 铺位：type = large（可做主力店 / 大型娱乐）、shop（标准铺）、kiosk（中庭快闪位）
      // grid = [列, 行, 宽, 高]，用于平面图；loc = 位置系数（临主入口、扶梯口更高）
      units: [
        { id: 'B1-01', floor: 'B1', area: 3000, loc: 1, type: 'large', kitchen: false, grid: [1, 1, 3, 3] },
        { id: 'B1-02', floor: 'B1', area: 200, loc: 1.05, type: 'shop', kitchen: true, grid: [4, 1, 2, 1] },
        { id: 'B1-03', floor: 'B1', area: 150, loc: 0.95, type: 'shop', kitchen: true, grid: [6, 1, 2, 1] },
        { id: 'B1-04', floor: 'B1', area: 120, loc: 0.9, type: 'shop', kitchen: false, grid: [4, 3, 2, 1] },
        { id: 'B1-05', floor: 'B1', area: 100, loc: 0.85, type: 'shop', kitchen: false, grid: [6, 3, 2, 1] },
        { id: 'B1-06', floor: 'B1', area: 40, loc: 1, type: 'kiosk', kitchen: false, grid: [6, 2, 1, 1] },
        { id: '1F-01', floor: '1F', area: 300, loc: 1.3, type: 'shop', kitchen: false, grid: [1, 1, 2, 1] },
        { id: '1F-02', floor: '1F', area: 220, loc: 1.1, type: 'shop', kitchen: false, grid: [3, 1, 2, 1] },
        { id: '1F-03', floor: '1F', area: 180, loc: 1, type: 'shop', kitchen: false, grid: [6, 1, 2, 1] },
        { id: '1F-04', floor: '1F', area: 250, loc: 1.1, type: 'shop', kitchen: true, grid: [1, 3, 2, 1] },
        { id: '1F-05', floor: '1F', area: 150, loc: 0.9, type: 'shop', kitchen: false, grid: [3, 3, 2, 1] },
        { id: '1F-06', floor: '1F', area: 30, loc: 1.3, type: 'kiosk', kitchen: false, grid: [5, 2, 1, 1] },
        { id: '2F-01', floor: '2F', area: 1500, loc: 1, type: 'large', kitchen: false, grid: [1, 1, 3, 3] },
        { id: '2F-02', floor: '2F', area: 260, loc: 1.05, type: 'shop', kitchen: false, grid: [4, 1, 2, 1] },
        { id: '2F-03', floor: '2F', area: 200, loc: 1, type: 'shop', kitchen: false, grid: [6, 1, 2, 1] },
        { id: '2F-04', floor: '2F', area: 180, loc: 0.95, type: 'shop', kitchen: false, grid: [4, 3, 2, 1] },
        { id: '2F-05', floor: '2F', area: 160, loc: 0.9, type: 'shop', kitchen: false, grid: [6, 3, 2, 1] },
        { id: '2F-06', floor: '2F', area: 30, loc: 1.1, type: 'kiosk', kitchen: false, grid: [5, 2, 1, 1] },
        { id: '3F-01', floor: '3F', area: 2500, loc: 1, type: 'large', kitchen: false, grid: [6, 1, 3, 3] },
        { id: '3F-02', floor: '3F', area: 350, loc: 1.05, type: 'shop', kitchen: true, grid: [1, 1, 2, 1] },
        { id: '3F-03', floor: '3F', area: 300, loc: 1, type: 'shop', kitchen: true, grid: [3, 1, 2, 1] },
        { id: '3F-04', floor: '3F', area: 280, loc: 0.95, type: 'shop', kitchen: true, grid: [1, 3, 2, 1] },
        { id: '3F-05', floor: '3F', area: 600, loc: 0.95, type: 'shop', kitchen: false, grid: [3, 3, 2, 1] },
        { id: '3F-06', floor: '3F', area: 40, loc: 1, type: 'kiosk', kitchen: false, grid: [4, 2, 1, 1] }
      ],
      // 平面图上的公共设施（不可点击，只做示意）
      decor: [
        { floor: 'B1', kind: 'parking', grid: [8, 1, 1, 3] },
        { floor: 'B1', kind: 'escalator', grid: [4, 2, 1, 1] },
        { floor: '1F', kind: 'entrance', grid: [8, 1, 1, 3] },
        { floor: '1F', kind: 'atrium', grid: [5, 1, 1, 1] },
        { floor: '1F', kind: 'escalator', grid: [5, 3, 1, 1] },
        { floor: '1F', kind: 'desk', grid: [6, 3, 2, 1] },
        { floor: '2F', kind: 'escalator', grid: [8, 1, 1, 3] },
        { floor: '3F', kind: 'escalator', grid: [5, 1, 1, 1] },
        { floor: '3F', kind: 'restroom', grid: [5, 3, 1, 1] }
      ]
    },

    // 业态参数
    // refRent 参考租金；salesPerM2 参考坪效（客流指数 = 1 时每㎡月营业额）；healthy 健康租售比（含物业费）
    // fitout 装修期（月）；leasePref 偏好租期（月）；weight 招商池出现权重
    formats: {
      anchor: {
        refRent: 58,
        salesPerM2: 690,
        healthy: 0.11,
        fitout: 2,
        leasePref: 36,
        weight: 0.08,
        quality: [0.45, 0.95],
        resilience: [70, 95]
      },
      dining: {
        refRent: 180,
        salesPerM2: 1210,
        healthy: 0.2,
        fitout: 1,
        leasePref: 24,
        weight: 0.24,
        quality: [0.2, 0.9],
        resilience: [25, 80]
      },
      retail: {
        refRent: 220,
        salesPerM2: 1440,
        healthy: 0.2,
        fitout: 1,
        leasePref: 24,
        weight: 0.3,
        quality: [0.2, 0.9],
        resilience: [20, 80]
      },
      entertainment: {
        refRent: 110,
        salesPerM2: 715,
        healthy: 0.21,
        fitout: 2,
        leasePref: 36,
        weight: 0.12,
        quality: [0.3, 0.9],
        resilience: [35, 85]
      },
      service: {
        refRent: 140,
        salesPerM2: 875,
        healthy: 0.21,
        fitout: 1,
        leasePref: 24,
        weight: 0.14,
        quality: [0.3, 0.9],
        resilience: [45, 90]
      },
      popup: {
        refRent: 380,
        salesPerM2: 2185,
        healthy: 0.22,
        fitout: 0,
        leasePref: 2,
        weight: 0.12,
        quality: [0.3, 0.95],
        resilience: [20, 60]
      }
    },

    leasing: {
      leaseOptions: [6, 12, 24, 36],
      popupLeaseOptions: [1, 2, 3],
      maxFree: 3,
      maxPct: 0.15,
      depositMonths: 2, // 押金 = 2 个月固定租金
      wtpNoise: 0.08, // 商户心理价位的个体差异（对数正态标准差）
      attractTrafficExp: 0.8, // 吸引力 = 客流趋势^0.8 × (0.85 + 0.3 × 口碑/100)
      attractRepBase: 0.85,
      attractRepK: 0.3,
      qualityRentK: 0.2, // 品质越高议价越强：心理价位 × (1 + 0.2 × (0.5 − 品质))
      spread: 0.1, // 成交概率曲线的陡峭程度
      minChance: 0.02,
      maxChance: 0.97,
      leaseMismatch: 0.03, // 租期与偏好每差 6 个月，心理价位 −3%
      freeShortfall: 0.06, // 免租期比装修期每少 1 个月，心理价位 −6%
      patience: 3, // 每个意向商户最多谈 3 次
      prospectLife: [2, 4], // 意向商户在招商池停留的月数
      poolMax: 8,
      initialProspects: 4, // 开局招商池至少 4 家意向商户
      newBase: 0.3, // 每月新增意向商户 = floor(0.3 + 1.8 × 吸引力得分 + 随机数)
      newK: 1.8,
      qualityRepK: 0.6, // 口碑越好，来谈的商户品质越高
      renewalNotice: 2, // 合同到期前 2 个月提醒续约
      renewalSatMid: 50, // 续约概率 = sigmoid((满意度 − 50)/9 − 0.15 × 调租百分点)
      renewalSatSpread: 9,
      renewalChangeK: 0.15,
      renewalOptions: [-0.05, 0, 0.05, 0.1],
      popupRenewalMul: 0.5,
      earlyExitSat: 30, // 满意度连续 2 个月低于 30，每月有 30% 概率提前退租
      earlyExitMonths: 2,
      earlyExitChance: 0.3,
      terminationMonths: 2, // 业主提前解约要赔 2 个月租金
      refurbCostPerM2: 350,
      refurbMin: 30000,
      refurbWtp: 0.08, // 每级翻新：心理价位 +8%
      refurbSales: 0.04, // 每级翻新：坪效 +4%
      refurbMax: 2,
      kitchenCost: 150000,
      kitchenMinArea: 120,
      newTenantSat: 65,
      initialSatRange: [48, 72],
      initialRemaining: [3, 26],
      initialRentRange: [0.88, 1.02]
    },

    traffic: {
      ref: 300000, // 基准客流（人次/月）：所有系数都为 1 时的客流
      open: [0.5, 0.4], // 开业系数 = 0.5 + 0.4 × 开业权重占比（铺位权重 = √面积 × 位置系数）
      mix: [0.85, 0.2], // 业态系数 = 0.85 + 0.2 × 配比得分
      mixTarget: { anchor: 0.12, dining: 0.28, retail: 0.32, entertainment: 0.12, service: 0.16 },
      anchorBoost: 0.05, // 每家开业主力店 +5%，最多算 3 家
      anchorMax: 3,
      quality: [0.9, 0.2], // 品质系数 = 0.9 + 0.2 × 平均品质
      rep: [0.75, 0.5], // 口碑系数 = 0.75 + 0.5 × 口碑/100
      clean: [0.82, 0.2], // 清洁系数 = 0.82 + 0.2 × 清洁度/100
      safety: [0.88, 0.15], // 安全系数 = 0.88 + 0.15 × 安全指数/100
      equipThreshold: 40, // 设备状态低于 40 开始拖累客流
      equipPenalty: { elevator: 0.1, hvac: 0.12, fire: 0, plumbing: 0.04, power: 0.08 },
      hvacSeasonMul: 1.5, // 冷暖季空调差的影响 ×1.5
      noise: 0.03,
      trendAlpha: 0.25, // 客流趋势 = 客流指数的指数移动平均，招商吸引力看趋势而不是单月
      salesElasticity: 0.9, // 营业额对客流指数的弹性
      salesNoise: 0.06,
      qualitySales: [0.8, 0.4], // 品质对坪效：0.8 + 0.4 × 品质
      parkingShare: 0.06, // 6% 的客人开车
      parkingFee: 5, // 平均每车次停车费
      crowdThreshold: 1.25, // 客流指数超过 1.25 时拥挤风险上升
      crowdSecurityK: 0.6 // 每超出 0.1，安全指数目标 −6%
    },

    tenants: {
      satBase: 55,
      burdenK: 45, // 租售比偏离健康值的影响
      burdenClamp: [-1, 0.6],
      cleanK: 0.15,
      cleanRef: 75,
      securityK: 0.15,
      securityRef: 75,
      serviceK: 0.15,
      serviceRef: 70,
      repK: 0.08,
      repRef: 50,
      equipPenalty: 8, // 电梯 / 空调 / 供电任一低于 30 时满意度目标 −8
      equipPenaltyBelow: 30,
      smoothing: 0.4 // 每月向目标值靠近 40%
    },

    reputation: {
      smoothing: 0.15,
      weights: { clean: 0.3, security: 0.25, service: 0.15, quality: 0.15, mix: 0.15 },
      offset: -20,
      popupBonus: 0.15 // 每家开业快闪店每月 +0.15 口碑（新鲜感）
    },

    staff: {
      depts: {
        security: { salary: 5500, start: 10, needBase: 5, trafficPerHead: 45000, perAnchor: 0.3, k: 1.7 },
        cleaning: { salary: 4200, start: 11, needBase: 4, trafficPerHead: 60000, perDining: 0.6, k: 1.7 },
        engineering: { salary: 7800, start: 4, needBase: 3, perKm2: 0.2, k: 1.6 },
        service: { salary: 5000, start: 5, needBase: 2, trafficPerHead: 120000, perTenant: 0.125, k: 1.5 }
      },
      startSkill: 0.5,
      skillBonus: 0.1, // 每级培训 +10% 人效
      trainMax: 3,
      trainCostPerHead: 1200,
      hireFeeMonths: 0.5, // 招聘费 = 半个月工资
      severanceMonths: 1, // 解雇补偿 = 1 个月工资
      maxHeadcount: 40,
      indexSmoothing: 0.5, // 安全、清洁、服务指数每月向目标值靠近 50%
      fireWeight: 0.2 // 安全指数目标 × (0.8 + 0.2 × 消防设施状态/100)
    },

    equipment: {
      items: {
        elevator: { wear: 2.2, routineCost: 14000, overhaulCost: 160000, overhaulGain: 55, overhaulTraffic: -0.03 },
        hvac: { wear: 2, routineCost: 16000, overhaulCost: 200000, overhaulGain: 55, overhaulTraffic: -0.03 },
        fire: { wear: 1.2, routineCost: 8000, overhaulCost: 120000, overhaulGain: 60, overhaulTraffic: 0 },
        plumbing: { wear: 1.5, routineCost: 6000, overhaulCost: 90000, overhaulGain: 55, overhaulTraffic: 0 },
        power: { wear: 1.3, routineCost: 6000, overhaulCost: 100000, overhaulGain: 55, overhaulTraffic: -0.01 }
      },
      routineWearMul: 0.35, // 日常保养让劣化速度降到 35%
      hvacSeasonWear: 1.4, // 冷暖季空调劣化 ×1.4
      plumbingRainyWear: 1.5, // 雨季给排水劣化 ×1.5
      engWear: [1.5, 0.5], // 劣化倍数 = 1.5 − 0.5 × min(工程覆盖率, 1.4)
      engCap: 1.4,
      overhaulEff: [0.7, 0.3], // 大修效果 × (0.7 + 0.3 × min(工程覆盖率, 1))
      wearNoise: 0.3,
      breakK: 0.5 // 故障概率 = 0.5 × (1 − 状态/100)²
    },

    energy: {
      perM2: 14, // 公区能耗（含中央空调）元/㎡/月
      perVisitor: 0.05,
      hvacInefficiency: 0.35, // 空调状态越差越费电：× (1 + 0.35 × (1 − 状态/100))
      retrofitCost: 180000,
      retrofitSaving: 0.12
    },

    marketing: {
      step: 10000,
      channels: {
        online: { scale: 50000, max: 0.08, maxSpend: 300000 },
        themed: { scale: 60000, max: 0.1, maxSpend: 300000, holidayMul: 1.4, repPer50k: 0.6, repMax: 2, sat: 1 },
        member: { scale: 50000, max: 0.05, maxSpend: 300000, salesMax: 0.05 }
      },
      fatigueDecay: 0.6, // 疲劳度 = 0.6 × 上月疲劳度 + 0.25 × 本月营销提升
      fatigueGain: 0.45,
      carryover: 0.3 // 上月营销效果的 30% 延续到本月
    },

    finance: {
      mgmtFeePerM2: 22, // 物业管理费，签约起收取（免租不免物业费）
      overhead: 120000, // 管理费用（管理团队、办公、系统、税费等）
      ownerShare: 0.25, // 业主分成：承租费 = 固定承租费 + 25% × 本月租金收入（含扣点）
      insurance: {
        none: { premium: 0, cover: 0 },
        basic: { premium: 12000, cover: 0.5 },
        full: { premium: 26000, cover: 0.8 }
      },
      loanStep: 100000,
      emergencyFee: 0.02, // 月末现金为负时自动动用贷款额度，另收 2% 手续费
      cashWarnMonths: 1.5
    },

    safety: {
      inspection: {
        months: [3, 6, 9, 12], // 季末月份
        chance: 0.6, // 每个季末有 60% 概率被抽查
        mid: 58,
        spread: 6,
        weights: { fire: 0.6, security: 0.25, clean: 0.15 },
        prepBonus: 8,
        prepCost: 15000,
        fine: 50000,
        deadline: 2, // 限期 2 个月整改
        fixThreshold: 70, // 消防设施状态达到 70 视为整改完成
        lateFine: 150000,
        closureTraffic: -0.25,
        lateRep: -10
      },
      accident: {
        base: 0.0004, // 每月基础概率
        fireK: 2, // × e^(2 × (1 − 消防状态/100))
        securityK: 1.6, // × e^(1.6 × (1 − 安全指数/100))
        diningK: 0.05, // × (1 + 0.05 × 开业餐饮数)
        crowdK: 2, // × (1 + 2 × max(0, 客流指数 − 1.25))
        negligenceFire: 40, // 事故发生时消防状态 < 40 或安全指数 < 50 视为管理失职 → 停业整顿，游戏结束
        negligenceSecurity: 50,
        cost: 600000, // 赔偿与修复（保险可赔）
        fine: 200000, // 罚款（保险不赔）
        rep: -30,
        traffic: [-0.3, -0.15], // 之后两个月的客流影响
        sat: -15
      }
    },

    score: {
      weights: { profit: 0.3, occupancy: 0.2, traffic: 0.15, satisfaction: 0.15, safety: 0.1, reputation: 0.1 },
      profitFloor: -2000000, // 累计净利润的 0 分线（按已玩月份折算）
      occupancy: [0.5, 0.95],
      traffic: [0.7, 1.3],
      satisfaction: [35, 85],
      reputation: [25, 85],
      safety: { incident: 5, inspectionFail: 12, accident: 35, avgWeight: 0.5 },
      minProfit: 0, // 累计净利润低于它（亏损）不能过关
      lossGrade: 'C' // 亏损时评级最高为 C
    },

    // 随机事件：kind = bad / good（难度倍数分别作用）；base = 基础月概率；cooldown = 触发后冷却月数；
    // options 里的效果字段说明见 docs/game-design.md「事件效果字段」。
    events: {
      rainLeak: {
        kind: 'bad',
        base: 0.08,
        k: 2.5,
        cooldown: 2,
        priority: 3,
        options: [
          { id: 'repair', cash: -35000, insured: true, equip: { plumbing: 12 }, clean: -2 },
          { id: 'temporary', cash: -8000, mods: [['traffic', -0.05, 1]], ctxSat: -8, equip: { plumbing: -3 } },
          { id: 'minimal', rep: -3, ctxSat: -12, chance: { p: 0.4, then: { followUp: 'rainLeak' } } }
        ]
      },
      elevatorFault: {
        kind: 'bad',
        breakMul: 1,
        cooldown: 2,
        priority: 3,
        options: [
          { id: 'oem', cash: -45000, equip: { elevator: 20 } },
          { id: 'normal', cash: -15000, equip: { elevator: 8 }, chance: { p: 0.3, then: { rep: -5, incident: 1 } } },
          { id: 'shutdown', mods: [['traffic', -0.06, 1]], sat: -6, equip: { elevator: -2 } }
        ]
      },
      hvacFault: {
        kind: 'bad',
        breakMul: 1,
        seasonMul: 1.6,
        offSeasonMul: 0.6,
        cooldown: 2,
        priority: 3,
        options: [
          { id: 'emergency', cash: -60000, equip: { hvac: 20 } },
          { id: 'partial', cash: -18000, mods: [['traffic', -0.05, 1]], sat: -5 },
          { id: 'wait', mods: [['traffic', -0.12, 1]], rep: -6, sat: -10, equip: { hvac: 5 } }
        ]
      },
      powerOutage: {
        kind: 'bad',
        breakMul: 0.8,
        rainyMul: 1.2,
        cooldown: 2,
        priority: 3,
        options: [
          { id: 'generator', cash: -15000, mods: [['traffic', -0.02, 1]] },
          { id: 'rental', cash: -40000, equip: { power: 15 } },
          { id: 'wait', mods: [['traffic', -0.08, 1]], sat: -6, rep: -2 }
        ]
      },
      pipeBurst: {
        kind: 'bad',
        breakMul: 0.6,
        coldMul: 1.5,
        cooldown: 2,
        priority: 3,
        options: [
          { id: 'fix', cash: -30000, insured: true, equip: { plumbing: 10 }, ctxSat: 2 },
          { id: 'patch', ctxSat: -6, equip: { plumbing: -2 }, chance: { p: 0.35, then: { followUp: 'pipeBurst' } } }
        ]
      },
      influencer: {
        kind: 'good',
        base: 0.04,
        perPopup: 0.04,
        perBoost: 0.05,
        minRep: 45,
        cooldown: 4,
        priority: 2,
        options: [
          { id: 'embrace', cash: -25000, mods: [['traffic', 0.15, 1]], rep: 5 },
          { id: 'natural', mods: [['traffic', 0.08, 1]], chance: { p: 0.3, then: { security: -6, rep: -2 } } },
          { id: 'decline', rep: -1 }
        ]
      },
      holidayPeak: {
        kind: 'good',
        base: 0.55,
        cooldown: 1,
        priority: 2,
        options: [
          { id: 'staffUp', cash: -30000, mods: [['traffic', 0.1, 1]], security: 3 },
          { id: 'normal', mods: [['traffic', 0.06, 1]], chance: { p: 0.3, then: { rep: -3, incident: 1 } } },
          { id: 'limit', cash: -5000, mods: [['traffic', 0.02, 1]], security: 5 }
        ]
      },
      tenantArrears: {
        kind: 'bad',
        stressMin: 0.15,
        k: 0.25,
        cooldown: 2,
        priority: 4,
        options: [
          { id: 'relief', mods: [['rent', -0.4, 3, 'ctx']], ctxSat: 15 },
          { id: 'terminate', vacate: 'forfeit', rep: -1 },
          { id: 'wait', chance: { p: 0.4, then: { vacate: 'forfeit', rep: -2 }, else: { ctxSat: -5 } } }
        ]
      },
      tenantRunaway: {
        kind: 'bad',
        satBelow: 35,
        stressMin: 0.3,
        k: 0.12,
        cooldown: 3,
        priority: 5,
        options: [
          { id: 'sue', cash: -20000, chance: { p: 0.5, then: { cash: 60000 } } },
          { id: 'relet', prospect: 1 },
          { id: 'dispose', cash: 8000, rep: 1 }
        ]
      },
      parkingDispute: {
        kind: 'bad',
        base: 0.05,
        cooldown: 2,
        priority: 1,
        options: [
          { id: 'compensate', cash: -3000, rep: 1 },
          { id: 'firm', chance: { p: 0.4, then: { rep: -6, followUp: 'mediaExposure' } } },
          {
            id: 'guides',
            cash: -24000,
            mods: [
              ['parking', 0.05, 6],
              ['eventChance', -0.6, 6, 'parkingDispute']
            ]
          }
        ]
      },
      mediaExposure: {
        kind: 'bad',
        base: 0.02,
        lowClean: 55,
        lowCleanAdd: 0.05,
        lowSecurity: 55,
        lowSecurityAdd: 0.04,
        perIncident: 0.03,
        cooldown: 3,
        priority: 4,
        options: [
          { id: 'respond', cash: -40000, rep: -3, clean: 8, security: 3 },
          { id: 'invite', cash: -10000, rep: 2, requires: { clean: 70, security: 70 } },
          { id: 'lowkey', rep: -10 }
        ]
      },
      competitor: {
        kind: 'bad',
        base: 0.035,
        minMonth: 7,
        max: 2,
        cooldown: 6,
        priority: 3,
        options: [
          { id: 'differentiate', cash: -80000, competition: 0.06 },
          { id: 'support', competition: 0.1, mods: [['rent', -0.05, 6]], sat: 10 },
          { id: 'ignore', competition: 0.12 }
        ]
      },
      subsidy: {
        kind: 'good',
        base: 0.04,
        cooldown: 6,
        priority: 1,
        options: [
          {
            id: 'vouchers',
            cash: -10000,
            mods: [
              ['traffic', 0.06, 2],
              ['sales', 0.05, 2]
            ]
          },
          { id: 'energyGrant', cash: 80000, requires: { equip: { hvac: 60 } } },
          { id: 'skip' }
        ]
      },
      theft: {
        kind: 'bad',
        base: 0.02,
        k: 0.25,
        crowdK: 3,
        incident: 1,
        cooldown: 1,
        priority: 2,
        options: [
          { id: 'police', cash: -10000, security: 5 },
          { id: 'compensate', cash: -25000, ctxSat: 8 },
          { id: 'record', rep: -4, ctxSat: -8, security: -2 }
        ]
      },
      customerDispute: {
        kind: 'bad',
        base: 0.04,
        k: 0.2,
        crowdK: 3,
        cooldown: 1,
        priority: 1,
        options: [
          { id: 'mediate', cash: -2000, service: 2 },
          { id: 'refund', cash: -8000, rep: 2 },
          { id: 'ignore', rep: -5, chance: { p: 0.3, then: { followUp: 'mediaExposure' } } }
        ]
      },
      fireHazard: {
        kind: 'bad',
        base: 0.03,
        k: 0.25,
        perDining: 0.008,
        cooldown: 2,
        priority: 4,
        options: [
          { id: 'fixNow', cash: -30000, equip: { fire: 12 } },
          {
            id: 'tenants',
            cash: -5000,
            chance: { p: 0.6, then: { equip: { fire: 5 } }, else: { mods: [['hazard', 0.5, 3]] } }
          },
          {
            id: 'delay',
            mods: [
              ['hazard', 1, 3],
              ['inspect', -12, 3]
            ]
          }
        ]
      },
      foodSafety: {
        kind: 'bad',
        base: 0.02,
        k: 0.08,
        cooldown: 3,
        priority: 3,
        options: [
          { id: 'joint', cash: -8000, rep: 2 },
          { id: 'suspend', mods: [['sales', -0.25, 1, 'ctx']], ctxSat: -10, rep: 1 },
          { id: 'ignore', rep: -6, chance: { p: 0.3, then: { followUp: 'mediaExposure' } } }
        ]
      },
      anchorRentCut: {
        kind: 'bad',
        base: 0.08,
        satBelow: 60,
        cooldown: 6,
        priority: 3,
        options: [
          { id: 'agree', mods: [['rent', -0.15, 12, 'ctx']], ctxSat: 20 },
          { id: 'partial', mods: [['rent', -0.07, 12, 'ctx']], ctxSat: 8 },
          { id: 'refuse', ctxSat: -10, chance: { p: 0.3, then: { vacate: 'leave' } } }
        ]
      },
      popupProposal: {
        kind: 'good',
        base: 0.12,
        cooldown: 2,
        priority: 1,
        options: [
          { id: 'accept', popup: 2 },
          { id: 'atrium', cash: 30000, mods: [['traffic', 0.03, 1]], clean: -4 },
          { id: 'decline' }
        ]
      },
      jointPromo: {
        kind: 'good',
        base: 0.06,
        minTenants: 8,
        cooldown: 3,
        priority: 1,
        options: [
          { id: 'cofund', cash: -30000, mods: [['traffic', 0.07, 1]], sat: 6 },
          { id: 'support', mods: [['traffic', 0.03, 1]], sat: 2 },
          { id: 'decline', sat: -3 }
        ]
      },
      energyPrice: {
        kind: 'bad',
        base: 0.025,
        minMonth: 4,
        max: 1,
        cooldown: 12,
        priority: 2,
        options: [
          { id: 'retrofit', cash: -150000, energyPrice: 0.08, retrofit: true, requires: { noRetrofit: true } },
          { id: 'adjust', energyPrice: 0.08, mods: [['energy', -0.05, 12]], sat: -3 },
          { id: 'accept', energyPrice: 0.08 }
        ]
      },
      staffTurnover: {
        kind: 'bad',
        base: 0.15,
        coverageBelow: 0.85,
        cooldown: 3,
        priority: 2,
        options: [
          { id: 'raise', salary: 0.08 },
          { id: 'rehire', cash: -12000 },
          { id: 'accept', staff: -2 }
        ]
      },
      extremeWeather: {
        kind: 'bad',
        base: 0.1,
        months: [1, 2, 7, 8, 12],
        cooldown: 2,
        priority: 1,
        options: [
          { id: 'shelter', cash: -10000, mods: [['traffic', 0.02, 1]], rep: 4 },
          {
            id: 'normal',
            mods: [
              ['traffic', -0.06, 1],
              ['energy', 0.06, 1]
            ]
          }
        ]
      },
      communityEvent: {
        kind: 'good',
        base: 0.05,
        cooldown: 3,
        priority: 1,
        options: [
          { id: 'host', cash: -12000, rep: 5, mods: [['traffic', 0.03, 1]] },
          { id: 'space', rep: 2, clean: -2 },
          { id: 'decline', rep: -1 }
        ]
      },
      illegalVendors: {
        kind: 'bad',
        base: 0.03,
        k: 0.15,
        cooldown: 2,
        priority: 1,
        options: [
          { id: 'clear', cash: -6000, security: 3 },
          { id: 'market', cash: -20000, mods: [['traffic', 0.02, 2]], rep: 2 },
          { id: 'ignore', rep: -3, sat: -4 }
        ]
      },
      campaignCrowd: {
        kind: 'bad',
        base: 0.035, // 主题活动每花 5 万元，月概率 +3.5%
        perSpend: 50000,
        crowdK: 0.8, // 拥挤度每 0.1，月概率 +8%
        minSpend: 30000,
        cooldown: 1,
        priority: 4,
        options: [
          { id: 'limit', cash: -20000, mods: [['traffic', -0.05, 1]], security: 4 },
          { id: 'police', cash: -45000, security: 8, rep: 1 },
          {
            id: 'proceed',
            mods: [['traffic', 0.03, 1]],
            chance: { p: 0.35, then: { cash: -180000, insured: true, rep: -12, sat: -4, incident: 1 } }
          }
        ]
      },
      majorAccident: {
        kind: 'bad',
        special: true,
        priority: 9,
        options: [
          { id: 'transparent', cash: -100000, rep: 10 },
          { id: 'legal', cash: -30000, rep: -5 }
        ]
      }
    }
  };

  /**
   * 文档化参数：path、建议取值范围 range、单位 unit（i18n 键 unit.*）。
   * 帮助页和 docs/game-design.md 的「通用参数表」按这里的顺序渲染；表格类参数（难度、业态、人员、设备、营销、保险）单独成表。
   */
  const PARAM_DOCS = [
    {
      group: 'game',
      items: [
        { path: 'game.months', range: [12, 60], unit: 'month' },
        { path: 'game.maxEventsPerMonth', range: [1, 5], unit: 'count' },
        { path: 'game.passScore', range: [40, 80], unit: 'point' }
      ]
    },
    {
      group: 'leasing',
      items: [
        { path: 'leasing.depositMonths', range: [0, 6], unit: 'month' },
        { path: 'leasing.spread', range: [0.03, 0.3], unit: 'ratio' },
        { path: 'leasing.wtpNoise', range: [0, 0.2], unit: 'ratio' },
        { path: 'leasing.qualityRentK', range: [0, 0.5], unit: 'ratio' },
        { path: 'leasing.leaseMismatch', range: [0, 0.1], unit: 'ratio' },
        { path: 'leasing.freeShortfall', range: [0, 0.2], unit: 'ratio' },
        { path: 'leasing.patience', range: [1, 6], unit: 'count' },
        { path: 'leasing.poolMax', range: [3, 12], unit: 'count' },
        { path: 'leasing.initialProspects', range: [0, 8], unit: 'count' },
        { path: 'leasing.renewalSatMid', range: [30, 70], unit: 'point' },
        { path: 'leasing.renewalSatSpread', range: [3, 20], unit: 'point' },
        { path: 'leasing.renewalChangeK', range: [0, 0.5], unit: 'perPct' },
        { path: 'leasing.earlyExitSat', range: [10, 50], unit: 'point' },
        { path: 'leasing.earlyExitChance', range: [0, 1], unit: 'prob' },
        { path: 'leasing.terminationMonths', range: [0, 6], unit: 'month' },
        { path: 'leasing.refurbCostPerM2', range: [100, 1000], unit: 'yuanPerM2' },
        { path: 'leasing.refurbWtp', range: [0, 0.2], unit: 'ratio' },
        { path: 'leasing.kitchenCost', range: [50000, 400000], unit: 'yuan' }
      ]
    },
    {
      group: 'traffic',
      items: [
        { path: 'traffic.ref', range: [100000, 800000], unit: 'visitors' },
        { path: 'traffic.anchorBoost', range: [0, 0.2], unit: 'ratio' },
        { path: 'traffic.noise', range: [0, 0.1], unit: 'ratio' },
        { path: 'traffic.salesElasticity', range: [0.3, 1.5], unit: 'ratio' },
        { path: 'traffic.parkingShare', range: [0, 0.3], unit: 'ratio' },
        { path: 'traffic.parkingFee', range: [0, 20], unit: 'yuan' },
        { path: 'traffic.crowdThreshold', range: [1, 2], unit: 'ratio' },
        { path: 'traffic.crowdSecurityK', range: [0, 2], unit: 'ratio' }
      ]
    },
    {
      group: 'tenants',
      items: [
        { path: 'tenants.satBase', range: [30, 70], unit: 'point' },
        { path: 'tenants.burdenK', range: [10, 80], unit: 'point' },
        { path: 'tenants.smoothing', range: [0.1, 1], unit: 'ratio' },
        { path: 'reputation.smoothing', range: [0.05, 0.5], unit: 'ratio' },
        { path: 'reputation.offset', range: [-40, 10], unit: 'point' }
      ]
    },
    {
      group: 'staff',
      items: [
        { path: 'staff.skillBonus', range: [0, 0.3], unit: 'ratio' },
        { path: 'staff.trainCostPerHead', range: [0, 5000], unit: 'yuan' },
        { path: 'staff.hireFeeMonths', range: [0, 2], unit: 'month' },
        { path: 'staff.severanceMonths', range: [0, 3], unit: 'month' },
        { path: 'staff.indexSmoothing', range: [0.1, 1], unit: 'ratio' }
      ]
    },
    {
      group: 'equipment',
      items: [
        { path: 'equipment.routineWearMul', range: [0.1, 1], unit: 'ratio' },
        { path: 'equipment.breakK', range: [0.1, 1], unit: 'ratio' },
        { path: 'energy.perM2', range: [3, 20], unit: 'yuanPerM2' },
        { path: 'energy.retrofitCost', range: [50000, 500000], unit: 'yuan' },
        { path: 'energy.retrofitSaving', range: [0, 0.3], unit: 'ratio' }
      ]
    },
    {
      group: 'marketing',
      items: [
        { path: 'marketing.fatigueDecay', range: [0, 0.9], unit: 'ratio' },
        { path: 'marketing.fatigueGain', range: [0, 1], unit: 'ratio' },
        { path: 'marketing.carryover', range: [0, 0.6], unit: 'ratio' }
      ]
    },
    {
      group: 'finance',
      items: [
        { path: 'finance.mgmtFeePerM2', range: [0, 60], unit: 'yuanPerM2' },
        { path: 'finance.overhead', range: [0, 200000], unit: 'yuan' },
        { path: 'finance.emergencyFee', range: [0, 0.1], unit: 'ratio' },
        { path: 'finance.ownerShare', range: [0, 0.5], unit: 'ratio' }
      ]
    },
    {
      group: 'safety',
      items: [
        { path: 'safety.inspection.chance', range: [0, 1], unit: 'prob' },
        { path: 'safety.inspection.mid', range: [40, 80], unit: 'point' },
        { path: 'safety.inspection.fine', range: [0, 300000], unit: 'yuan' },
        { path: 'safety.inspection.deadline', range: [1, 6], unit: 'month' },
        { path: 'safety.inspection.fixThreshold', range: [50, 90], unit: 'point' },
        { path: 'safety.inspection.lateFine', range: [0, 500000], unit: 'yuan' },
        { path: 'safety.accident.base', range: [0, 0.005], unit: 'prob' },
        { path: 'safety.accident.negligenceFire', range: [0, 70], unit: 'point' },
        { path: 'safety.accident.negligenceSecurity', range: [0, 70], unit: 'point' },
        { path: 'safety.accident.cost', range: [100000, 3000000], unit: 'yuan' },
        { path: 'safety.accident.fine', range: [0, 1000000], unit: 'yuan' },
        { path: 'safety.accident.crowdK', range: [0, 5], unit: 'ratio' }
      ]
    }
  ];

  return { BALANCE, PARAM_DOCS };
});
