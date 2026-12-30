/**
 * 演示数据：「示例广场」3 个区域、12 个点位、2 条路线，以及最近 30 天的巡检记录与工单。
 * 人名只用张三、李四、王五（巡检员）和赵六、钱七（维修）、孙八（主管）。
 *
 * 生成结果只由 now、语言和随机种子决定（种子固定），单测可以复现。
 * 照片只生成「规格」（尺寸、文字、色调），真正的图片由界面层用 canvas 画出来。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(
      require('./util.js'),
      require('./schedule.js'),
      require('./workorder.js'),
      require('./service.js')
    );
  else root.PatrolDemo = factory(root.PatrolUtil, root.PatrolSchedule, root.PatrolTickets, root.PatrolService);
})(typeof self !== 'undefined' ? self : this, function (U, S, T, Svc) {
  'use strict';

  const MIN = 60 * 1000;
  const HOUR = 60 * MIN;
  const HISTORY_DAYS = 30;

  /** 可复现的伪随机数（mulberry32） */
  function rng(seed) {
    let a = seed >>> 0;
    const next = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return {
      next,
      int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
      chance: (p) => next() < p,
      pick: (arr) => arr[Math.floor(next() * arr.length)]
    };
  }

  const TEXT = {
    zh: {
      org: '示例广场',
      hint: '巡检点 · 请勿遮挡或撕毁',
      areas: [
        ['地下车库', 'B1 ~ B2 层'],
        ['设备机房', '配电、水泵、发电机、冷站'],
        ['公共区域', '1F ~ 屋面']
      ],
      items: [
        ['消防通道畅通', '无堆物、未上锁'],
        ['灭火器压力正常', '压力表指针在绿区'],
        ['应急灯正常', '按测试键能亮'],
        ['无积水', '地面、集水坑无明显积水'],
        ['照明正常', ''],
        ['疏散指示正常', '指示牌常亮、方向正确'],
        ['设备运行无异响', ''],
        ['温湿度正常', '温度不高于 35℃'],
        ['门锁完好', ''],
        ['无可燃物堆放', ''],
        ['监控摄像头正常', '画面清晰、角度未偏'],
        ['排水泵运行正常', '自动启停正常']
      ],
      templates: ['车库', '机房', '公共区'],
      points: [
        ['B1 车库入口', 'B1-01', 'B1 层坡道口'],
        ['B1 消防通道', 'B1-02', 'B1 层东北角楼梯间'],
        ['B2 排水泵坑', 'B2-01', 'B2 层西侧集水坑'],
        ['B2 充电桩区', 'B2-02', 'B2 层南区充电车位'],
        ['高压配电房', 'EQ-01', 'B1 层配电室'],
        ['消防水泵房', 'EQ-02', 'B2 层泵房'],
        ['柴油发电机房', 'EQ-03', 'B1 层发电机房'],
        ['空调冷冻机房', 'EQ-04', 'B2 层冷站'],
        ['1F 中庭', 'PA-1F', '一层中庭北侧'],
        ['2F 东侧安全出口', 'PA-2F', '二层东侧走廊尽头'],
        ['3F 餐饮区后通道', 'PA-3F', '三层餐饮区后场'],
        ['屋面天台', 'PA-RF', '顶层天台入口']
      ],
      routes: ['地下车库与机房巡检', '公共区域安全巡检'],
      routeNote: ['每天两次，夜班重点看积水和机房温度', '营业日下午和闭店后各一次'],
      inspectors: ['张三', '李四', '王五'],
      fixers: ['赵六', '钱七'],
      boss: '孙八',
      notes: {
        0: ['通道内堆放纸箱', '楼梯间门被杂物挡住一半', '通道口停放了电动车'],
        1: ['灭火器压力偏低，指针在红区', '灭火器箱缺一具'],
        2: ['应急灯按测试键不亮', '应急灯外壳破损'],
        3: ['集水坑水位偏高，约 30 cm', '地面有大面积积水', '墙角渗水'],
        4: ['两盏灯不亮', '灯管闪烁'],
        5: ['安全出口指示牌不亮', '指示方向贴反'],
        6: ['设备有明显异响', '风机皮带打滑声'],
        7: ['机房温度 37℃，排风扇停转', '湿度偏高，墙面返潮'],
        8: ['门锁损坏无法上锁', '闭门器松动'],
        9: ['后通道堆放食用油桶和纸箱', '堆放装修废料'],
        10: ['摄像头画面模糊', '摄像头角度偏移'],
        11: ['排水泵未自动启动', '排水泵启停频繁']
      },
      fixNotes: ['已清理完毕', '已更换配件，运行正常', '已通知相关商户整改并复查', '已抽水并疏通排水沟'],
      rejectNotes: ['复查仍有问题，请继续处理', '现场未处理干净，请重做'],
      closeNotes: ['复查合格', '已确认正常'],
      remarks: ['顺带检查了周边区域，无异常', '已提醒商户注意'],
      manual: [
        ['2F 东侧安全出口闭门器松动', '门关不严，需要调整闭门器', 'high'],
        ['屋面天台护栏油漆脱落', '护栏局部锈蚀，建议安排除锈刷漆', 'low']
      ],
      photoAfter: '处理后'
    },
    en: {
      org: 'Sample Plaza',
      hint: 'Patrol point · Do not cover or remove',
      areas: [
        ['Underground Car Park', 'Levels B1–B2'],
        ['Plant Rooms', 'Power, pumps, generator, chillers'],
        ['Public Areas', '1F to rooftop']
      ],
      items: [
        ['Fire exit clear', 'Nothing stored, not locked'],
        ['Extinguisher pressure OK', 'Needle in the green zone'],
        ['Emergency light works', 'Lights up on test button'],
        ['No standing water', 'Floor and sump pits dry'],
        ['Lighting OK', ''],
        ['Exit signs OK', 'Lit and pointing the right way'],
        ['No abnormal equipment noise', ''],
        ['Temperature & humidity OK', 'Not above 35 °C'],
        ['Door lock intact', ''],
        ['No combustibles stored', ''],
        ['CCTV camera OK', 'Clear image, angle unchanged'],
        ['Drain pump running', 'Starts and stops automatically']
      ],
      templates: ['Car park', 'Plant room', 'Public area'],
      points: [
        ['B1 car park entrance', 'B1-01', 'B1 ramp'],
        ['B1 fire exit', 'B1-02', 'B1 north-east stairwell'],
        ['B2 sump pit', 'B2-01', 'B2 west sump'],
        ['B2 EV charging bays', 'B2-02', 'B2 south bays'],
        ['HV switch room', 'EQ-01', 'B1 switch room'],
        ['Fire pump room', 'EQ-02', 'B2 pump room'],
        ['Generator room', 'EQ-03', 'B1 generator room'],
        ['Chiller plant room', 'EQ-04', 'B2 chiller plant'],
        ['1F atrium', 'PA-1F', 'North side of the atrium'],
        ['2F east exit', 'PA-2F', 'End of the 2F east corridor'],
        ['3F food court back corridor', 'PA-3F', 'Behind the 3F food court'],
        ['Rooftop', 'PA-RF', 'Rooftop access door']
      ],
      routes: ['Car park & plant rooms', 'Public area safety round'],
      routeNote: ['Twice a day; at night check water and plant room temperature', 'Afternoon and after closing'],
      inspectors: ['Zhang San', 'Li Si', 'Wang Wu'],
      fixers: ['Zhao Liu', 'Qian Qi'],
      boss: 'Sun Ba',
      notes: {
        0: ['Boxes stored in the fire exit', 'Stairwell door half blocked', 'E-scooter parked at the exit'],
        1: ['Extinguisher pressure low, needle in red', 'One extinguisher missing from the cabinet'],
        2: ['Emergency light does not light on test', 'Emergency light housing cracked'],
        3: ['Sump water level high, about 30 cm', 'Large puddle on the floor', 'Water seeping at the wall'],
        4: ['Two lights out', 'Flickering tube'],
        5: ['Exit sign not lit', 'Exit sign pointing the wrong way'],
        6: ['Loud noise from equipment', 'Fan belt slipping'],
        7: ['Room at 37 °C, exhaust fan stopped', 'High humidity, damp walls'],
        8: ['Lock broken, cannot be locked', 'Door closer loose'],
        9: ['Oil drums and boxes in the back corridor', 'Renovation waste stored'],
        10: ['Camera image blurry', 'Camera angle shifted'],
        11: ['Drain pump did not start', 'Drain pump cycling too often']
      },
      fixNotes: [
        'Cleared',
        'Part replaced, working normally',
        'Tenant notified and re-checked',
        'Water pumped out, drain cleared'
      ],
      rejectNotes: ['Still not fixed, please continue', 'Not cleaned up properly, please redo'],
      closeNotes: ['Re-check passed', 'Confirmed OK'],
      remarks: ['Also checked the surroundings, all fine', 'Reminded the tenant'],
      manual: [
        ['2F east exit door closer loose', 'The door does not close fully; adjust the closer', 'high'],
        ['Rooftop railing paint peeling', 'Some rust on the railing; schedule repainting', 'low']
      ],
      photoAfter: 'After'
    }
  };

  // 每个点位（下标）的检查项（下标）异常热点：概率
  const HOTSPOTS = {
    1: { 0: 0.15 },
    2: { 3: 0.25, 11: 0.08 },
    6: { 7: 0.07 },
    8: { 10: 0.05 },
    10: { 9: 0.18, 0: 0.1 }
  };
  const ITEM_PRIORITY = {
    0: 'high',
    1: 'high',
    2: 'medium',
    3: 'medium',
    7: 'urgent',
    9: 'high',
    10: 'low',
    11: 'high'
  };

  /**
   * 生成演示数据。
   * @param {{now:number, lang?:string, seed?:number}} opts
   * @returns {object} { areas, items, templates, points, routes, people, runs, checkins, tickets, settings, photos }
   */
  function generate(opts) {
    const now = opts.now;
    const L = TEXT[opts.lang === 'en' ? 'en' : 'zh'];
    const R = rng(opts.seed == null ? 20261230 : opts.seed);
    const today = U.dateKey(now);
    const createdAt = U.startOfDay(U.addDays(today, -(HISTORY_DAYS + 10)));
    let seq = 0;
    const id = (p) => 'demo_' + p + '_' + (++seq).toString(36);

    const areas = L.areas.map(([name, note]) => ({ id: id('area'), name, note, createdAt, updatedAt: createdAt }));
    const items = L.items.map(([name, hint]) => ({ id: id('item'), name, hint, createdAt, updatedAt: createdAt }));
    const I = (i) => items[i].id;
    const tplItems = [
      [0, 1, 2, 3, 4],
      [6, 7, 8, 1, 3],
      [0, 5, 2, 9, 10]
    ];
    const templates = L.templates.map((name, i) => ({
      id: id('tpl'),
      name,
      itemIds: tplItems[i].map(I),
      createdAt,
      updatedAt: createdAt
    }));
    const points = L.points.map(([name, code, location], i) => {
      const group = i < 4 ? 0 : i < 8 ? 1 : 2;
      const extra = i === 2 || i === 5 ? [I(11)] : [];
      return {
        id: id('pt'),
        name,
        code,
        areaId: areas[group].id,
        location,
        templateId: templates[group].id,
        itemIds: extra,
        createdAt,
        updatedAt: createdAt
      };
    });
    const people = L.inspectors.map((name) => ({ id: id('person'), name, createdAt, updatedAt: createdAt }));
    const routes = [
      {
        id: id('route'),
        name: L.routes[0],
        note: L.routeNote[0],
        pointIds: points.slice(0, 8).map((p) => p.id),
        plans: [
          S.normalizePlan({
            effectiveAt: createdAt,
            enabled: true,
            type: 'daily',
            times: ['09:00', '21:00'],
            graceMinutes: 30
          })
        ],
        archived: false,
        createdAt,
        updatedAt: createdAt
      },
      {
        id: id('route'),
        name: L.routes[1],
        note: L.routeNote[1],
        pointIds: points.slice(8).map((p) => p.id),
        plans: [
          S.normalizePlan({
            effectiveAt: createdAt,
            enabled: true,
            type: 'weekly',
            weekdays: [1, 3, 5, 6, 7],
            times: ['14:00', '22:30'],
            graceMinutes: 45
          })
        ],
        archived: false,
        createdAt,
        updatedAt: createdAt
      }
    ];

    const tplById = U.indexById(templates);
    const itemsOfPoint = (p) => {
      const ids = tplById.get(p.templateId).itemIds.concat(p.itemIds);
      return Array.from(new Set(ids)).map((x) => items.findIndex((it) => it.id === x));
    };

    const runs = [];
    const checkins = [];
    const tickets = [];
    const photos = [];
    const abnormalList = [];
    const from = U.addDays(today, -HISTORY_DAYS);

    for (const route of routes) {
      const slots = S.slotsBetween(route, from, today);
      for (const slot of slots) {
        const isToday = slot.date === today;
        const age = U.diffDays(slot.date, today);
        // 今天：只给已经能完整做完的班次生成记录；其余留给用户自己巡
        if (isToday && slot.plannedAt + (slot.graceMinutes + 75) * MIN > now) continue;
        if (!isToday && slot.cutoff > now) continue;
        // 漏巡概率随时间降低（让趋势图有变化）
        const pMiss = isToday ? 0 : 0.04 + 0.1 * (age / HISTORY_DAYS);
        if (R.chance(pMiss)) continue;
        const late = !isToday && R.chance(0.08);
        const inspector = R.chance(0.45) ? people[0] : R.pick(people);
        let start = late
          ? slot.windowEnd + R.int(5, 50) * MIN
          : slot.plannedAt + R.int(-Math.floor(slot.graceMinutes * 0.7), Math.floor(slot.graceMinutes * 0.7)) * MIN;
        start = Math.max(start, slot.windowStart);
        const order = route.pointIds.slice();
        let outOfOrderAt = -1;
        if (R.chance(0.06) && order.length > 2) {
          outOfOrderAt = R.int(0, order.length - 2);
          [order[outOfOrderAt], order[outOfOrderAt + 1]] = [order[outOfOrderAt + 1], order[outOfOrderAt]];
        }
        const skip = R.chance(0.05) ? new Set([R.pick(order)]) : new Set();
        const run = {
          id: id('run'),
          routeId: route.id,
          routeName: route.name,
          slotKey: slot.key,
          plannedAt: slot.plannedAt,
          windowEnd: slot.windowEnd,
          cutoff: slot.cutoff,
          personId: inspector.id,
          personName: inspector.name,
          pointIds: route.pointIds.slice(),
          startedAt: start,
          finishedAt: null,
          status: 'finished',
          summary: null,
          createdAt: start,
          updatedAt: start
        };
        let t = start + R.int(1, 4) * MIN;
        const runCheckins = [];
        const visited = [];
        order.forEach((pid, idx) => {
          if (skip.has(pid)) return;
          const p = points.find((x) => x.id === pid);
          const area = areas.find((a) => a.id === p.areaId);
          const pIndex = points.indexOf(p);
          const expected = route.pointIds.find((x) => !visited.includes(x) && !skip.has(x));
          visited.push(pid);
          const results = itemsOfPoint(p).map((ii) => {
            const hot = (HOTSPOTS[pIndex] && HOTSPOTS[pIndex][ii]) || 0.012;
            let status = 'ok';
            if (R.chance(hot)) status = 'abnormal';
            else if (R.chance(0.015)) status = 'na';
            return {
              itemId: items[ii].id,
              itemName: items[ii].name,
              hint: items[ii].hint,
              status,
              note: status === 'abnormal' ? R.pick(L.notes[ii]) : '',
              photoIds: [],
              ticketId: null,
              _ii: ii
            };
          });
          const c = {
            id: id('ci'),
            runId: run.id,
            routeId: route.id,
            pointId: p.id,
            pointName: p.name,
            pointCode: p.code,
            areaId: area.id,
            areaName: area.name,
            location: p.location,
            seq: route.pointIds.indexOf(p.id),
            checkedAt: t,
            method: R.chance(0.7) ? 'scan' : 'manual',
            outOfOrder: outOfOrderAt >= 0 && expected !== pid,
            expectedPointId: outOfOrderAt >= 0 && expected !== pid ? expected : null,
            results,
            remark: R.chance(0.04) ? R.pick(L.remarks) : '',
            createdAt: t,
            updatedAt: t + 2 * MIN
          };
          runCheckins.push(c);
          for (const r of results) if (r.status === 'abnormal') abnormalList.push({ c, r, run, route, idx });
          t += R.int(3, 7) * MIN;
        });
        run.finishedAt = t + R.int(1, 3) * MIN;
        run.updatedAt = run.finishedAt;
        checkins.push(...runCheckins);
        runs.push(run);
      }
    }

    // 异常转工单，按创建时间顺序编号
    abnormalList.sort((a, b) => a.c.checkedAt - b.c.checkedAt);
    const recentPhotoSlots = new Set(abnormalList.slice(-10).map((x) => x.c.id + x.r.itemId));
    for (const { c, r, run } of abnormalList) {
      const ii = r._ii;
      if (!(ITEM_PRIORITY[ii] && R.chance(0.85)) && !R.chance(0.4)) continue;
      const at = c.checkedAt + R.int(1, 6) * MIN;
      if (at > now) continue;
      const priority = ITEM_PRIORITY[ii] || 'medium';
      const assignee = c.areaId === areas[1].id ? L.fixers[0] : L.fixers[1];
      if (recentPhotoSlots.has(c.id + r.itemId)) {
        const pid = id('ph');
        r.photoIds.push(pid);
        photos.push({
          id: pid,
          ownerType: 'checkin',
          ownerId: c.id,
          itemId: r.itemId,
          label: r.itemName,
          sub: c.pointName,
          tone: 'warn',
          width: 640,
          height: 480,
          createdAt: c.checkedAt + MIN
        });
      }
      let ticket = T.create(
        {
          title: c.pointName + ' · ' + r.itemName,
          description: r.note,
          location: c.areaName + ' · ' + c.pointName + '（' + c.location + '）',
          areaId: c.areaId,
          pointId: c.pointId,
          priority,
          assignee,
          dueAt: T.defaultDue(priority, at)
        },
        {
          id: id('wo'),
          no: T.nextNo(
            tickets.map((x) => x.no),
            U.dateKey(at)
          ),
          at,
          by: run.personName,
          photoIds: r.photoIds.slice(),
          source: { runId: run.id, checkinId: c.id, itemId: r.itemId, pointId: c.pointId },
          eventId: id('ev')
        }
      );
      r.ticketId = ticket.id;
      ticket = advance(ticket, at, priority, assignee);
      tickets.push(ticket);
    }

    // 两张手动新建的工单
    L.manual.forEach(([title, desc, priority], k) => {
      const at = now - (k === 0 ? 26 : 9 * 24) * HOUR + R.int(0, 120) * MIN;
      const p = k === 0 ? points[9] : points[11];
      const area = areas.find((a) => a.id === p.areaId);
      let ticket = T.create(
        {
          title,
          description: desc,
          location: area.name + ' · ' + p.name,
          areaId: area.id,
          pointId: p.id,
          priority,
          assignee: L.fixers[0],
          dueAt: T.defaultDue(priority, at)
        },
        {
          id: id('wo'),
          no: T.nextNo(
            tickets.map((x) => x.no),
            U.dateKey(at)
          ),
          at,
          by: L.boss,
          eventId: id('ev')
        }
      );
      ticket = advance(ticket, at, priority, L.fixers[0]);
      tickets.push(ticket);
    });

    // 按工单年龄决定停在哪个状态：越新的工单越可能还没处理完；偶尔退回、偶尔超期
    function advance(ticket, at, priority, assignee) {
      const ageH = (now - at) / HOUR;
      const sla = T.DEFAULT_SLA_HOURS[priority];
      const r = R.next();
      let target;
      if (ageH < 24) target = r < 0.45 ? 'open' : r < 0.8 ? 'processing' : 'review';
      else if (ageH < 24 * 4) target = r < 0.15 ? 'open' : r < 0.4 ? 'processing' : r < 0.6 ? 'review' : 'closed';
      else if (ageH < 24 * 10) target = r < 0.06 ? 'processing' : r < 0.12 ? 'review' : 'closed';
      else target = r < 0.03 ? 'processing' : 'closed';
      const reject = R.chance(0.14);
      const plan = {
        open: [],
        processing: reject ? ['start', 'submit', 'reject'] : ['start'],
        review: reject ? ['start', 'submit', 'reject', 'submit'] : ['start', 'submit'],
        closed: reject ? ['start', 'submit', 'reject', 'submit', 'close'] : ['start', 'submit', 'close']
      }[target];
      const slow = R.chance(0.2);
      const step = (h) => Math.round(h * HOUR);
      const gap = {
        start: () => step(slow ? sla * 0.6 : 0.2 + R.next() * 1.4),
        submit: () => step(slow ? sla * 0.8 : Math.max(0.5, sla * (0.1 + R.next() * 0.35))),
        reject: () => step(0.5 + R.next() * 4),
        close: () => step(0.5 + R.next() * 6)
      };
      let when = at;
      for (const action of plan) {
        when += gap[action]();
        if (when > now) break;
        const by = action === 'reject' || action === 'close' ? L.boss : assignee;
        const note =
          action === 'submit'
            ? R.pick(L.fixNotes)
            : action === 'reject'
              ? R.pick(L.rejectNotes)
              : action === 'close'
                ? R.pick(L.closeNotes)
                : '';
        let photoIds = [];
        if (action === 'submit' && ageH < 24 * 8 && R.chance(0.5)) {
          const pid = id('ph');
          photoIds = [pid];
          photos.push({
            id: pid,
            ownerType: 'ticket',
            ownerId: ticket.id,
            label: L.photoAfter,
            sub: ticket.title,
            tone: 'ok',
            width: 640,
            height: 480,
            createdAt: when
          });
        }
        ticket = T.transition(ticket, action, { at: when, by, note, photoIds, eventId: id('ev') });
      }
      return ticket;
    }

    for (const run of runs) {
      const list = checkins.filter((c) => c.runId === run.id);
      run.summary = Svc.runSummary(run, list, run.finishedAt);
    }
    for (const c of checkins) for (const r of c.results) delete r._ii;

    return {
      areas,
      items,
      templates,
      points,
      routes,
      people,
      runs,
      checkins,
      tickets,
      photos,
      settings: { orgName: L.org, labelHint: L.hint, currentPersonId: people[0].id, defaultPriority: 'medium' }
    };
  }

  return { HISTORY_DAYS, generate, rng };
});
