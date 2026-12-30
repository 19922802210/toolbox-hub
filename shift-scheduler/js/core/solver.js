/* 排班求解器（纯逻辑，UMD）
 *
 * 两个阶段：
 *   1. 可行解搜索：把每天每个班次看成一个「需要若干人的组」，用二分支深度优先搜索（选某人进某组 / 排除此人），
 *      MRV（最紧的组优先）+ 前向检查 + 约束传播（休息、连续天数、上限、技能、强制指派），带 Luby 重启。
 *      搜索树走完仍无解就是「已证明无解」。
 *   2. 优化：在可行解上做模拟退火，邻域为「同日转移 / 互换」「两人连续若干天整块交换」「增减人手（允许超编时）」，
 *      每一步都只接受仍满足全部硬约束的状态。
 *
 * 所有函数都写成生成器：每做一小段工作就 yield 一次进度，调用方（Web Worker、主线程分片、命令行）决定何时继续，
 * 传入 'stop' 可以提前结束。随机数全部来自可设种子的 PRNG，迭代次数固定，所以同一项目 + 同一种子结果相同
 * （除非撞上时间上限，见 docs/algorithm.md「可复现性」）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(require('./model.js'), require('./score.js'), require('./prng.js'));
  else root.ShiftSolver = factory(root.ShiftModel, root.ShiftScore, root.ShiftPrng);
})(typeof self !== 'undefined' ? self : this, function (M, Score, Prng) {
  'use strict';

  const BIG = 1 << 29;

  // 状态数组编号（回溯轨迹里记录的是「哪个数组、哪个下标、旧值」）
  const A_MASK = 0;
  const A_CAND = 1;
  const A_CC = 2;
  const A_CNT = 3;
  const A_NS = 4;
  const A_NN = 5;
  const A_CD = 6;
  const A_POT = 7;
  const A_RA = 8;
  const A_RC = 9;

  /** Luby 序列（1, 1, 2, 1, 1, 2, 4, …），用于重启时的失败次数上限 */
  function luby(i) {
    for (let k = 1; k < 31; k++) if (i === (1 << k) - 1) return 1 << (k - 1);
    for (let k = 1; k < 31; k++) {
      if (1 << (k - 1) <= i && i < (1 << k) - 1) return luby(i - (1 << (k - 1)) + 1);
    }
    return 1;
  }

  function popcount(m) {
    let c = 0;
    while (m) {
      m &= m - 1;
      c++;
    }
    return c;
  }

  function finiteOr(v, big) {
    return Number.isFinite(v) ? v : big;
  }

  /**
   * 创建一次可行解搜索。
   * @param {object} inst model.compile() 的结果
   * @param {object} targets score.computeTargets() 的结果（值排序启发式用）
   * @param {object} rng prng.createRng() 的结果
   * @returns {{run: function(object): Generator, rootOk: boolean}}
   */
  function createSearch(inst, targets, rng) {
    const P = inst.P;
    const D = inst.D;
    const S = inst.S;
    const G = inst.G;
    const K = inst.K;
    const lo = inst.lo;
    const hi = inst.hi;
    const ct = inst.conflict.table;
    const maxDelta = inst.conflict.maxDelta;
    const persons = inst.persons;

    const skillOf = new Int32Array(P);
    const minS = new Int32Array(P);
    const maxS = new Int32Array(P);
    const maxN = new Int32Array(P);
    const maxC = new Int32Array(P);
    for (let p = 0; p < P; p++) {
      const per = persons[p];
      skillOf[p] = per.skillMask;
      minS[p] = per.minShifts;
      maxS[p] = finiteOr(per.maxShifts, BIG);
      maxN[p] = finiteOr(per.maxNights, BIG);
      maxC[p] = finiteOr(per.maxConsec, BIG);
    }
    const isNight = new Uint8Array(S);
    for (let s = 0; s < S; s++) isNight[s] = (inst.nightMask >> s) & 1;

    // 技能要求拍平：组 g 的要求在 [reqStart[g], reqStart[g+1])
    const reqStart = new Int32Array(G + 1);
    let R = 0;
    for (let g = 0; g < G; g++) R += inst.skillReqs[g].length;
    const reqBit = new Int32Array(R);
    const reqMin = new Int16Array(R);
    {
      let r = 0;
      for (let g = 0; g < G; g++) {
        reqStart[g] = r;
        for (const q of inst.skillReqs[g]) {
          reqBit[r] = q.bit;
          reqMin[r] = q.min;
          r++;
        }
      }
      reqStart[G] = r;
    }

    const tS = targets.shifts;
    const tN = targets.nights;

    // ---- 状态 ----
    const mask = new Uint16Array(P * D);
    const cand = new Uint8Array(G * P);
    const candCount = new Int16Array(G);
    const cnt = new Int16Array(G);
    const nShifts = new Int16Array(P);
    const nNights = new Int16Array(P);
    const candDay = new Int16Array(P * D);
    const potential = new Int32Array(P);
    const reqAsg = new Int16Array(R);
    const reqCand = new Int16Array(R);
    const arrs = [mask, cand, candCount, cnt, nShifts, nNights, candDay, potential, reqAsg, reqCand];

    let trail = new Int32Array(1 << 15);
    let tp = 0;
    function set(a, i, v) {
      if (tp + 3 > trail.length) {
        const bigger = new Int32Array(trail.length * 2);
        bigger.set(trail);
        trail = bigger;
      }
      trail[tp++] = a;
      trail[tp++] = i;
      trail[tp++] = arrs[a][i];
      arrs[a][i] = v;
    }
    function undoTo(m) {
      while (tp > m) {
        const old = trail[--tp];
        const i = trail[--tp];
        const a = trail[--tp];
        arrs[a][i] = old;
      }
    }

    // 待检查的组（队列 + 去重标记）
    const gQueue = new Int32Array(G);
    const gIn = new Uint8Array(G);
    let gq = 0;
    function enqueue(g) {
      if (!gIn[g]) {
        gIn[g] = 1;
        gQueue[gq++] = g;
      }
    }
    function clearQueue() {
      while (gq > 0) gIn[gQueue[--gq]] = 0;
    }

    /** 某人某天还能贡献的班次数上界：min(当天剩余可上班次数, 当天仍可选的组数) */
    function termOf(p, d) {
      const left = K - popcount(mask[p * D + d]);
      if (left <= 0) return 0;
      const c = candDay[p * D + d];
      return c < left ? c : left;
    }

    function removeCand(g, p) {
      const ci = g * P + p;
      if (!cand[ci]) return true;
      const d = (g / S) | 0;
      const pd = p * D + d;
      const t0 = termOf(p, d);
      set(A_CAND, ci, 0);
      set(A_CC, g, candCount[g] - 1);
      set(A_CD, pd, candDay[pd] - 1);
      const t1 = termOf(p, d);
      if (t1 !== t0) {
        set(A_POT, p, potential[p] + t1 - t0);
        if (potential[p] < minS[p]) return false;
      }
      const sk = skillOf[p];
      if (sk) {
        for (let r = reqStart[g]; r < reqStart[g + 1]; r++) if (sk & reqBit[r]) set(A_RC, r, reqCand[r] - 1);
      }
      enqueue(g);
      return true;
    }

    function removeFromDay(p, d) {
      for (let s = 0; s < S; s++) {
        const g = d * S + s;
        if (cand[g * P + p] && !removeCand(g, p)) return false;
      }
      return true;
    }

    function assign(p, g) {
      const ci = g * P + p;
      if (!cand[ci]) return false;
      const d = (g / S) | 0;
      const s = g - d * S;
      const pd = p * D + d;
      const t0 = termOf(p, d);
      set(A_CAND, ci, 0);
      set(A_CC, g, candCount[g] - 1);
      set(A_CD, pd, candDay[pd] - 1);
      set(A_MASK, pd, mask[pd] | (1 << s));
      set(A_CNT, g, cnt[g] + 1);
      set(A_NS, p, nShifts[p] + 1);
      if (isNight[s]) set(A_NN, p, nNights[p] + 1);
      const t1 = termOf(p, d);
      set(A_POT, p, potential[p] + 1 + t1 - t0);
      const sk = skillOf[p];
      if (sk) {
        for (let r = reqStart[g]; r < reqStart[g + 1]; r++) {
          if (sk & reqBit[r]) {
            set(A_RA, r, reqAsg[r] + 1);
            set(A_RC, r, reqCand[r] - 1);
          }
        }
      }
      enqueue(g);

      // 同一天的其他班次：到达每天上限，或时间重叠 / 休息不足
      const used = popcount(mask[pd]);
      for (let s2 = 0; s2 < S; s2++) {
        if (s2 === s) continue;
        const g2 = d * S + s2;
        if (!cand[g2 * P + p]) continue;
        if ((used >= K || ct[s * S + s2]) && !removeCand(g2, p)) return false;
      }
      // 前后几天：跨零点重叠或休息不足
      for (let delta = 1; delta <= maxDelta; delta++) {
        const dA = d - delta;
        if (dA >= 0) {
          for (let s2 = 0; s2 < S; s2++) {
            const g2 = dA * S + s2;
            if (cand[g2 * P + p] && ct[(delta * S + s2) * S + s] && !removeCand(g2, p)) return false;
          }
        }
        const dB = d + delta;
        if (dB < D) {
          for (let s2 = 0; s2 < S; s2++) {
            const g2 = dB * S + s2;
            if (cand[g2 * P + p] && ct[(delta * S + s) * S + s2] && !removeCand(g2, p)) return false;
          }
        }
      }
      // 班次上限
      if (nShifts[p] >= maxS[p]) {
        if (nShifts[p] > maxS[p]) return false;
        for (let g2 = 0; g2 < G; g2++) if (cand[g2 * P + p] && !removeCand(g2, p)) return false;
      }
      // 夜班上限
      if (isNight[s] && nNights[p] >= maxN[p]) {
        if (nNights[p] > maxN[p]) return false;
        for (let g2 = 0; g2 < G; g2++) {
          if (isNight[g2 % S] && cand[g2 * P + p] && !removeCand(g2, p)) return false;
        }
      }
      // 连续上班天数：只有包含 d 的连续块两端的那一天可能受影响
      if (maxC[p] < D) {
        const base = p * D;
        let a = d;
        while (a > 0 && mask[base + a - 1]) a--;
        let b = d;
        while (b < D - 1 && mask[base + b + 1]) b++;
        const len = b - a + 1;
        if (len > maxC[p]) return false;
        if (a > 0) {
          let l = 0;
          for (let x = a - 2; x >= 0 && mask[base + x]; x--) l++;
          if (l + 1 + len > maxC[p] && !removeFromDay(p, a - 1)) return false;
        }
        if (b < D - 1) {
          let r = 0;
          for (let y = b + 2; y < D && mask[base + y]; y++) r++;
          if (len + 1 + r > maxC[p] && !removeFromDay(p, b + 1)) return false;
        }
      }
      return potential[p] >= minS[p];
    }

    const tmpList = new Int32Array(P);

    /** 检查一个组：容量、候选数、技能；能推出的强制指派 / 排除直接做掉 */
    function checkGroup(g) {
      const c = cnt[g];
      if (c > hi[g]) return false;
      const need = lo[g] - c;
      const cap = hi[g] - c;
      if (candCount[g] < need) return false;
      const r0 = reqStart[g];
      const r1 = reqStart[g + 1];
      for (let r = r0; r < r1; r++) {
        const def = reqMin[r] - reqAsg[r];
        if (def > 0 && (def > cap || reqCand[r] < def)) return false;
      }
      if (cap <= 0) {
        if (candCount[g] > 0) {
          for (let p = 0; p < P; p++) if (cand[g * P + p] && !removeCand(g, p)) return false;
        }
        return true;
      }
      // 技能缺口正好等于剩余名额：剩下的名额只能给持证的人
      for (let r = r0; r < r1; r++) {
        const def = reqMin[r] - reqAsg[r];
        if (def > 0 && def === cap) {
          for (let p = 0; p < P; p++) {
            if (cand[g * P + p] && !(skillOf[p] & reqBit[r]) && !removeCand(g, p)) return false;
          }
        }
      }
      // 候选人数正好等于缺口：全部指派
      const need2 = lo[g] - cnt[g];
      if (need2 > 0 && candCount[g] === need2) {
        let n = 0;
        for (let p = 0; p < P; p++) if (cand[g * P + p]) tmpList[n++] = p;
        const list = tmpList.slice(0, n);
        for (let i = 0; i < n; i++) if (cand[g * P + list[i]] && !assign(list[i], g)) return false;
      }
      // 持证候选人数正好等于技能缺口：持证的人全部指派
      for (let r = r0; r < r1; r++) {
        const def = reqMin[r] - reqAsg[r];
        if (def > 0 && reqCand[r] === def) {
          let n = 0;
          for (let p = 0; p < P; p++) if (cand[g * P + p] && skillOf[p] & reqBit[r]) tmpList[n++] = p;
          const list = tmpList.slice(0, n);
          for (let i = 0; i < n; i++) if (cand[g * P + list[i]] && !assign(list[i], g)) return false;
        }
      }
      return true;
    }

    function propagate() {
      while (gq > 0) {
        const g = gQueue[--gq];
        gIn[g] = 0;
        if (!checkGroup(g)) {
          clearQueue();
          return false;
        }
      }
      return true;
    }

    // ---- 初始状态：候选人、潜力、锁定格 ----
    let rootOk = true;
    (function init() {
      const locked = inst.locked;
      const lockMask = inst.lockMask;
      for (let d = 0; d < D; d++) {
        for (let s = 0; s < S; s++) {
          const g = d * S + s;
          if (hi[g] <= 0) continue;
          for (let p = 0; p < P; p++) {
            const per = persons[p];
            if (per.leave[d]) continue;
            if (isNight[s] && (per.dayOnly || maxN[p] === 0)) continue;
            if (maxS[p] === 0) continue;
            if (locked[p * D + d] && !(lockMask[p * D + d] & (1 << s))) continue;
            cand[g * P + p] = 1;
            candCount[g]++;
            candDay[p * D + d]++;
            const sk = skillOf[p];
            if (sk) for (let r = reqStart[g]; r < reqStart[g + 1]; r++) if (sk & reqBit[r]) reqCand[r]++;
          }
        }
      }
      for (let p = 0; p < P; p++) {
        let pot = 0;
        for (let d = 0; d < D; d++) pot += Math.min(K, candDay[p * D + d]);
        potential[p] = pot;
        if (pot < minS[p]) rootOk = false;
      }
      if (!rootOk) return;
      for (let g = 0; g < G; g++) enqueue(g);
      if (!propagate()) {
        rootOk = false;
        return;
      }
      // 锁定的班次先指派
      for (let p = 0; p < P && rootOk; p++) {
        for (let d = 0; d < D && rootOk; d++) {
          const lm = locked[p * D + d] ? lockMask[p * D + d] : 0;
          if (!lm) continue;
          for (let s = 0; s < S; s++) {
            if (!(lm & (1 << s))) continue;
            // 约束传播可能已经把这一格强制指派了（例如当天候选人数正好等于需求），这时锁定已满足，不能再指派一次
            if (mask[p * D + d] & (1 << s)) continue;
            const g = d * S + s;
            if (!assign(p, g) || !propagate()) {
              clearQueue();
              rootOk = false;
              break;
            }
          }
        }
      }
    })();

    // ---- 决策 ----
    const pri = new Int32Array(G);
    function reshuffle() {
      for (let g = 0; g < G; g++) pri[g] = rng.int(1000);
    }
    reshuffle();

    let decG = -1;
    let decP = -1;
    const NOISE = 1.5;

    function valueScore(p, d, s) {
      const per = persons[p];
      const bit = 1 << s;
      let sc = (tS[p] - nShifts[p]) * 2;
      if (isNight[s]) sc += (tN[p] - nNights[p]) * 2;
      const urgent = minS[p] - nShifts[p];
      if (urgent > 0) sc += (6 * urgent) / Math.max(1, potential[p] - nShifts[p]);
      if (per.avoidShiftMask & bit) sc -= 3;
      else if (per.wantShiftMask) sc += per.wantShiftMask & bit ? 1 : -2;
      if (per.avoidDay[d]) sc -= 4;
      if (per.wantDay[d]) sc += 2;
      if (d > 0 && mask[p * D + d - 1]) sc += 0.6;
      return sc + rng.next() * NOISE;
    }

    function choosePerson(g, filter, restrict) {
      const d = (g / S) | 0;
      const s = g - d * S;
      let best = -1;
      let bestSc = -Infinity;
      for (let p = 0; p < P; p++) {
        if (!cand[g * P + p]) continue;
        const skilled = filter !== 0 && (skillOf[p] & filter) !== 0;
        if (restrict && !skilled) continue;
        let sc = valueScore(p, d, s);
        if (skilled) sc += 50;
        if (sc > bestSc) {
          bestSc = sc;
          best = p;
        }
      }
      return best;
    }

    /** 选下一步：返回 0 = 已是完整解，1 = 有决策（decG/decP），-1 = 走不下去 */
    function chooseDecision() {
      let bestG = -1;
      let bestKey = Infinity;
      let bestFilter = 0;
      for (let g = 0; g < G; g++) {
        const need = lo[g] - cnt[g];
        let slack = need > 0 ? candCount[g] - need : Infinity;
        let filter = 0;
        for (let r = reqStart[g]; r < reqStart[g + 1]; r++) {
          const def = reqMin[r] - reqAsg[r];
          if (def > 0) {
            const sl = reqCand[r] - def;
            if (sl < slack || filter === 0) {
              if (sl < slack) slack = sl;
              filter = reqBit[r];
            }
          }
        }
        if (slack === Infinity) continue;
        const key = Math.min(slack, 3) * 1e7 + ((g / S) | 0) * 1e3 + pri[g];
        if (key < bestKey) {
          bestKey = key;
          bestG = g;
          bestFilter = filter;
        }
      }
      if (bestG >= 0) {
        decG = bestG;
        decP = choosePerson(bestG, bestFilter, lo[bestG] - cnt[bestG] <= 0);
        return decP >= 0 ? 1 : -1;
      }
      // 所有组都满了：还有人没达到最少班次（只可能在允许超编时出现）
      let bp = -1;
      let bdef = 0;
      for (let p = 0; p < P; p++) {
        const def = minS[p] - nShifts[p];
        if (def > bdef) {
          bdef = def;
          bp = p;
        }
      }
      if (bp < 0) return 0;
      let bg = -1;
      let bsc = -Infinity;
      for (let g = 0; g < G; g++) {
        if (!cand[g * P + bp] || cnt[g] >= hi[g]) continue;
        const d = (g / S) | 0;
        const sc = valueScore(bp, d, g - d * S) - (cnt[g] - inst.baseDemand[g]) * 3;
        if (sc > bsc) {
          bsc = sc;
          bg = g;
        }
      }
      if (bg < 0) return -1;
      decG = bg;
      decP = bp;
      return 1;
    }

    /** 一次有失败上限的深度优先搜索（二分支：指派 / 排除） */
    function* dfs(failLimit, ctl) {
      const stM = [];
      const stG = [];
      const stP = [];
      let fails = 0;
      for (;;) {
        ctl.nodes++;
        if ((ctl.nodes & 255) === 0) {
          const cmd = yield { phase: 'search', nodes: ctl.nodes, restarts: ctl.restarts };
          if (cmd === 'stop') return 'stop';
          if (ctl.now() > ctl.deadline) return 'time';
          if (ctl.totalFails > ctl.failBudget) return 'budget';
        }
        const dec = chooseDecision();
        if (dec === 0) return 'sat';
        let ok = false;
        if (dec === 1) {
          stM.push(tp);
          stG.push(decG);
          stP.push(decP);
          ok = assign(decP, decG) && propagate();
          if (!ok) clearQueue();
        }
        if (ok) continue;
        for (;;) {
          fails++;
          ctl.totalFails++;
          if (!stM.length) return 'unsat';
          if (fails > failLimit) return 'limit';
          const m = stM.pop();
          const g = stG.pop();
          const p = stP.pop();
          undoTo(m);
          clearQueue();
          if (removeCand(g, p) && propagate()) break;
          clearQueue();
        }
      }
    }

    /**
     * 带重启的完整搜索。
     * @param {{now: function(): number, deadline: number, failBudget?: number, baseFails?: number}} ctl
     * @returns {Generator} 最终 return {status: 'feasible'|'infeasible'|'unknown', masks?, reason?}
     */
    function* run(ctl) {
      ctl.nodes = ctl.nodes || 0;
      ctl.restarts = ctl.restarts || 0;
      ctl.totalFails = ctl.totalFails || 0;
      if (ctl.failBudget === undefined) ctl.failBudget = Infinity;
      const baseFails = ctl.baseFails || 60;
      if (!rootOk) return { status: 'infeasible', proof: 'root' };
      const rootMark = tp;
      for (let i = 1; ; i++) {
        const res = yield* dfs(baseFails * luby(i), ctl);
        if (res === 'sat') return { status: 'feasible', masks: mask.slice() };
        if (res === 'unsat') return { status: 'infeasible', proof: 'search' };
        if (res !== 'limit') return { status: 'unknown', reason: res };
        undoTo(rootMark);
        clearQueue();
        ctl.restarts++;
        reshuffle();
      }
    }

    return { run, rootOk };
  }

  /**
   * 只找可行解（诊断用的「可行性判定」）。
   * @param {object} inst
   * @param {{seed?: *, now?: function, deadline?: number, failBudget?: number}} [opts]
   */
  function* feasible(inst, opts) {
    const o = opts || {};
    const targets = o.targets || Score.computeTargets(inst);
    const rng = o.rng || Prng.createRng(o.seed === undefined ? 1 : o.seed);
    const search = createSearch(inst, targets, rng);
    const ctl = {
      now: o.now || Date.now,
      deadline: o.deadline === undefined ? Infinity : o.deadline,
      failBudget: o.failBudget === undefined ? Infinity : o.failBudget
    };
    const res = yield* search.run(ctl);
    res.nodes = ctl.nodes;
    res.fails = ctl.totalFails;
    return res;
  }

  /**
   * 模拟退火优化（只在可行解之间移动）。
   * @returns {Generator} 最终 return {masks, iterations, stoppedBy}
   */
  function* optimize(inst, masks0, weights, targets, rng, ctl) {
    const P = inst.P;
    const D = inst.D;
    const S = inst.S;
    const G = inst.G;
    const K = inst.K;
    const persons = inst.persons;
    const ct = inst.conflict.table;
    const maxDelta = inst.conflict.maxDelta;
    const nightMask = inst.nightMask;
    const weekendLike = inst.weekendLike;
    const locked = inst.locked;
    const lo = inst.lo;
    const hi = inst.hi;
    const base = inst.baseDemand;

    const masks = masks0.slice();
    const bestMasks = masks0.slice();
    const iters = ctl.iterations;
    if (P < 2 || D < 1 || S < 1 || iters <= 0) return { masks: bestMasks, iterations: 0, stoppedBy: 'done' };

    const wFS = weights.fairShifts || 0;
    const wFN = weights.fairNights || 0;
    const wFW = weights.fairWeekends || 0;
    const wPref = weights.preferences || 0;
    const wFrag = weights.fragmented || 0;
    const wRest = weights.restBlocks || 0;
    const wOver = weights.overstaff || 0;
    const tS = targets.shifts;
    const tN = targets.nights;
    const tW = targets.weekends;
    const elig = targets.nightEligible;

    const skillOf = new Int32Array(P);
    const minS = new Int32Array(P);
    const maxS = new Int32Array(P);
    const maxN = new Int32Array(P);
    const maxC = new Int32Array(P);
    for (let p = 0; p < P; p++) {
      skillOf[p] = persons[p].skillMask;
      minS[p] = persons[p].minShifts;
      maxS[p] = finiteOr(persons[p].maxShifts, BIG);
      maxN[p] = finiteOr(persons[p].maxNights, BIG);
      maxC[p] = finiteOr(persons[p].maxConsec, BIG);
    }

    // 技能要求拍平 + 当前持证人数
    const reqStart = new Int32Array(G + 1);
    let R = 0;
    for (let g = 0; g < G; g++) R += inst.skillReqs[g].length;
    const reqBit = new Int32Array(R);
    const reqMin = new Int16Array(R);
    const skilled = new Int16Array(R);
    {
      let r = 0;
      for (let g = 0; g < G; g++) {
        reqStart[g] = r;
        for (const q of inst.skillReqs[g]) {
          reqBit[r] = q.bit;
          reqMin[r] = q.min;
          r++;
        }
      }
      reqStart[G] = r;
    }

    const cntG = new Int16Array(G);
    let overTotal = 0;
    for (let p = 0; p < P; p++) {
      for (let d = 0; d < D; d++) {
        let m = masks[p * D + d];
        while (m) {
          const bit = m & -m;
          m ^= bit;
          const s = 31 - Math.clz32(bit);
          const g = d * S + s;
          cntG[g]++;
          for (let r = reqStart[g]; r < reqStart[g + 1]; r++) if (skillOf[p] & reqBit[r]) skilled[r]++;
        }
      }
    }
    for (let g = 0; g < G; g++) if (cntG[g] > base[g]) overTotal += cntG[g] - base[g];

    const flexible = [];
    for (let g = 0; g < G; g++) if (hi[g] > lo[g]) flexible.push(g);

    // ---- 行检查与行罚分 ----
    let scC = 0;
    let scN = 0;
    let scW = 0;
    /** 检查第 p 行是否满足个人相关的硬约束，同时统计班次数 / 夜班 / 周末班 */
    function scanRow(p) {
      const per = persons[p];
      const b = p * D;
      let c = 0;
      let n = 0;
      let w = 0;
      let run = 0;
      for (let d = 0; d < D; d++) {
        const m = masks[b + d];
        if (!m) {
          run = 0;
          continue;
        }
        if (per.leave[d]) return false;
        if (per.dayOnly && m & nightMask) return false;
        const pc = popcount(m);
        if (pc > K) return false;
        if (pc > 1) {
          let ma = m;
          while (ma) {
            const ba = ma & -ma;
            ma ^= ba;
            const a = 31 - Math.clz32(ba);
            let mb = ma;
            while (mb) {
              const bb = mb & -mb;
              mb ^= bb;
              if (ct[a * S + (31 - Math.clz32(bb))]) return false;
            }
          }
        }
        for (let delta = 1; delta <= maxDelta && d + delta < D; delta++) {
          const m2 = masks[b + d + delta];
          if (!m2) continue;
          let ma = m;
          while (ma) {
            const ba = ma & -ma;
            ma ^= ba;
            const a = 31 - Math.clz32(ba);
            let mb = m2;
            while (mb) {
              const bb = mb & -mb;
              mb ^= bb;
              if (ct[(delta * S + a) * S + (31 - Math.clz32(bb))]) return false;
            }
          }
        }
        run++;
        if (run > maxC[p]) return false;
        c += pc;
        n += popcount(m & nightMask);
        if (weekendLike[d]) w += pc;
      }
      if (c > maxS[p] || c < minS[p] || n > maxN[p]) return false;
      scC = c;
      scN = n;
      scW = w;
      return true;
    }

    function rowPenalty(p) {
      const per = persons[p];
      const b = p * D;
      let pref = 0;
      let frag = 0;
      let rest = 0;
      const sp = per.wantShiftMask | per.avoidShiftMask;
      for (let d = 0; d < D; d++) {
        const m = masks[b + d];
        if (per.wantDay[d] && !m) pref++;
        if (per.avoidDay[d] && m) pref++;
        if (m && sp) {
          let mm = m;
          while (mm) {
            const bit = mm & -mm;
            mm ^= bit;
            if (per.avoidShiftMask & bit) pref++;
            else if (per.wantShiftMask && !(per.wantShiftMask & bit)) pref++;
          }
        }
        if (d > 0 && d < D - 1) {
          const pv = masks[b + d - 1] !== 0;
          const nx = masks[b + d + 1] !== 0;
          if (m && !pv && !nx) frag++;
          else if (!m && pv && nx) rest++;
        }
      }
      return wPref * pref + wFrag * frag + wRest * rest;
    }

    function personPen(p, c, n, w) {
      let v = wFS * (c - tS[p]) * (c - tS[p]) + wFW * (w - tW[p]) * (w - tW[p]);
      if (elig[p]) v += wFN * (n - tN[p]) * (n - tN[p]);
      return v + rowPenalty(p);
    }

    const cS = new Int32Array(P);
    const cN = new Int32Array(P);
    const cW = new Int32Array(P);
    const pen = new Float64Array(P);
    let cur = wOver * overTotal;
    for (let p = 0; p < P; p++) {
      if (!scanRow(p)) {
        // 理论上不会发生：输入的可行解不满足个人约束。保守处理：不优化，原样返回
        return { masks: bestMasks, iterations: 0, stoppedBy: 'invalid' };
      }
      cS[p] = scC;
      cN[p] = scN;
      cW[p] = scW;
      pen[p] = personPen(p, scC, scN, scW);
      cur += pen[p];
    }
    let best = cur;

    // ---- 改动记录 ----
    const MAXCH = 32;
    const chP = new Int32Array(MAXCH);
    const chD = new Int32Array(MAXCH);
    const chOld = new Int32Array(MAXCH);
    const chNew = new Int32Array(MAXCH);
    let nch = 0;
    const touched = new Int32Array(G);
    const stamp = new Int32Array(G);
    let nt = 0;
    let moveId = 0;

    function touch(g) {
      if (stamp[g] !== moveId) {
        stamp[g] = moveId;
        touched[nt++] = g;
      }
    }
    function bump(p, d, s, delta) {
      const g = d * S + s;
      const a = cntG[g];
      const b = a + delta;
      cntG[g] = b;
      const bs = base[g];
      overTotal += (b > bs ? b - bs : 0) - (a > bs ? a - bs : 0);
      const sk = skillOf[p];
      if (sk) for (let r = reqStart[g]; r < reqStart[g + 1]; r++) if (sk & reqBit[r]) skilled[r] += delta;
      touch(g);
    }
    function applyCell(p, d, nm) {
      const i = p * D + d;
      const om = masks[i];
      if (om === nm) return;
      masks[i] = nm;
      let rem = om & ~nm;
      while (rem) {
        const bit = rem & -rem;
        rem ^= bit;
        bump(p, d, 31 - Math.clz32(bit), -1);
      }
      let add = nm & ~om;
      while (add) {
        const bit = add & -add;
        add ^= bit;
        bump(p, d, 31 - Math.clz32(bit), 1);
      }
    }
    function addChange(p, d, nm) {
      if (nch >= MAXCH) return;
      chP[nch] = p;
      chD[nch] = d;
      chOld[nch] = masks[p * D + d];
      chNew[nch] = nm;
      nch++;
    }
    function groupsOk() {
      for (let i = 0; i < nt; i++) {
        const g = touched[i];
        if (cntG[g] < lo[g] || cntG[g] > hi[g]) return false;
        for (let r = reqStart[g]; r < reqStart[g + 1]; r++) if (skilled[r] < reqMin[r]) return false;
      }
      return true;
    }
    function revert() {
      for (let k = nch - 1; k >= 0; k--) applyCell(chP[k], chD[k], chOld[k]);
    }

    function randomBit(m) {
      const n = popcount(m);
      let k = n > 1 ? rng.int(n) : 0;
      let mm = m;
      for (;;) {
        const bit = mm & -mm;
        if (k === 0) return bit;
        mm ^= bit;
        k--;
      }
    }

    // ---- 生成一个邻域动作，返回涉及的两个人（p1, p2；没有动作时 p1 = -1） ----
    let mvP1 = -1;
    let mvP2 = -1;
    function propose() {
      nch = 0;
      mvP1 = -1;
      mvP2 = -1;
      const roll = rng.next();
      if (flexible.length && roll < 0.2) {
        // 增减人手（只在允许超编或需求被放宽的组上）
        const g = flexible[rng.int(flexible.length)];
        const d = (g / S) | 0;
        const s = g - d * S;
        const bit = 1 << s;
        const p = rng.int(P);
        if (locked[p * D + d]) return;
        const m = masks[p * D + d];
        if (m & bit) {
          if (cntG[g] <= lo[g]) return;
          addChange(p, d, m & ~bit);
        } else {
          if (cntG[g] >= hi[g]) return;
          addChange(p, d, m | bit);
        }
        mvP1 = p;
        return;
      }
      const p = rng.int(P);
      let q = rng.int(P - 1);
      if (q >= p) q++;
      if (roll < 0.6) {
        // 同日转移 / 互换
        const d = rng.int(D);
        const mp = masks[p * D + d];
        if (!mp || locked[p * D + d] || locked[q * D + d]) return;
        const bit = randomBit(mp);
        const mq = masks[q * D + d];
        if (mq & bit) return;
        if (mq && K === 1) {
          const t = randomBit(mq);
          addChange(p, d, (mp & ~bit) | t);
          addChange(q, d, (mq & ~t) | bit);
        } else {
          addChange(p, d, mp & ~bit);
          addChange(q, d, mq | bit);
        }
      } else {
        // 两人连续 L 天整块交换（保持每天每班人数不变）
        const d1 = rng.int(D);
        const L = 1 + rng.int(Math.min(7, D - d1));
        let same = true;
        for (let d = d1; d < d1 + L; d++) {
          if (locked[p * D + d] || locked[q * D + d]) return;
          if (masks[p * D + d] !== masks[q * D + d]) same = false;
        }
        if (same) return;
        for (let d = d1; d < d1 + L; d++) {
          const a = masks[p * D + d];
          const b = masks[q * D + d];
          if (a !== b) {
            addChange(p, d, b);
            addChange(q, d, a);
          }
        }
      }
      mvP1 = p;
      mvP2 = q;
    }

    let newC1 = 0;
    let newN1 = 0;
    let newW1 = 0;
    let newPen1 = 0;
    let newPen2 = 0;
    /** 应用动作并算出代价变化；不可行返回 NaN（已撤销） */
    function tryMove() {
      moveId++;
      nt = 0;
      const overBefore = overTotal;
      for (let k = 0; k < nch; k++) applyCell(chP[k], chD[k], chNew[k]);
      if (!groupsOk() || !scanRow(mvP1)) {
        revert();
        return NaN;
      }
      newC1 = scC;
      newN1 = scN;
      newW1 = scW;
      newPen1 = personPen(mvP1, newC1, newN1, newW1);
      let delta = newPen1 - pen[mvP1] + wOver * (overTotal - overBefore);
      if (mvP2 >= 0) {
        if (!scanRow(mvP2)) {
          revert();
          return NaN;
        }
        newPen2 = personPen(mvP2, scC, scN, scW);
        delta += newPen2 - pen[mvP2];
      }
      return delta;
    }
    function commit() {
      cS[mvP1] = newC1;
      cN[mvP1] = newN1;
      cW[mvP1] = newW1;
      pen[mvP1] = newPen1;
      if (mvP2 >= 0) {
        cS[mvP2] = scC;
        cN[mvP2] = scN;
        cW[mvP2] = scW;
        pen[mvP2] = newPen2;
      }
    }

    // ---- 温度标定：随机试 300 个可行动作，取恶化量均值 ----
    let sumPos = 0;
    let nPos = 0;
    for (let i = 0; i < 300; i++) {
      propose();
      if (mvP1 < 0 || nch === 0) continue;
      const delta = tryMove();
      if (Number.isNaN(delta)) continue;
      revert();
      if (delta > 1e-9) {
        sumPos += delta;
        nPos++;
      }
    }
    const T0 = nPos ? (sumPos / nPos) * 0.6 : 1;
    const Tend = T0 * 0.002;
    const cool = Math.pow(Tend / T0, 1 / iters);
    let T = T0;

    let stoppedBy = 'done';
    let it = 0;
    for (; it < iters; it++) {
      if ((it & 2047) === 0 && it > 0) {
        const cmd = yield { phase: 'optimize', iter: it, iters, best };
        if (cmd === 'stop') {
          stoppedBy = 'user';
          break;
        }
        if (ctl.now() > ctl.deadline) {
          stoppedBy = 'time';
          break;
        }
      }
      T *= cool;
      propose();
      if (mvP1 < 0 || nch === 0) continue;
      const delta = tryMove();
      if (Number.isNaN(delta)) continue;
      if (delta <= 0 || rng.next() < Math.exp(-delta / T)) {
        commit();
        cur += delta;
        if (cur < best - 1e-9) {
          best = cur;
          bestMasks.set(masks);
        }
      } else revert();
    }
    // bestScore 是增量维护的罚分；单测会拿它和 score.evaluate() 的完整计算结果比对
    return { masks: bestMasks, iterations: it, stoppedBy, bestScore: best };
  }

  /**
   * 求解入口。
   * @param {object} project 已规范化的项目
   * @param {{seed?: *, effort?: string, iterations?: number, timeLimitMs?: number, now?: function}} [opts]
   * @returns {Generator} 进度对象；最终 return 结果：
   *   {status: 'ok'|'infeasible'|'unknown'|'stopped'|'error', masks?, rows?, score?, meta}
   */
  function* solve(project, opts) {
    const o = opts || {};
    const now = o.now || Date.now;
    const t0 = now();
    const seed = o.seed !== undefined ? o.seed : project.solver.seed;
    const effort = o.effort || project.solver.effort;
    const timeLimitMs = o.timeLimitMs !== undefined ? o.timeLimitMs : project.solver.timeLimitSec * 1000;
    const deadline = t0 + timeLimitMs;
    const meta = { seed, effort, engine: o.engine || 'sync', elapsedMs: 0, iterations: 0, nodes: 0, restarts: 0 };

    if (!project.people.length || !project.shifts.length) {
      meta.elapsedMs = now() - t0;
      return { status: 'error', error: !project.people.length ? 'noPeople' : 'noShifts', meta };
    }
    const inst = M.compile(project);
    const targets = Score.computeTargets(inst, project.weights);
    const rng = Prng.createRng(seed);
    const first = yield { phase: 'search', nodes: 0, restarts: 0 };
    if (first === 'stop') {
      meta.elapsedMs = now() - t0;
      return { status: 'stopped', reason: 'stop', meta };
    }

    const search = createSearch(inst, targets, rng.fork('search'));
    const ctl = { now, deadline, failBudget: Infinity };
    const feas = yield* search.run(ctl);
    meta.nodes = ctl.nodes;
    meta.restarts = ctl.restarts;
    if (feas.status !== 'feasible') {
      meta.elapsedMs = now() - t0;
      if (feas.status === 'infeasible') return { status: 'infeasible', proof: feas.proof, meta };
      return { status: feas.reason === 'stop' ? 'stopped' : 'unknown', reason: feas.reason, meta };
    }

    const iterations =
      o.iterations !== undefined
        ? o.iterations
        : Math.round((M.EFFORTS[effort] || M.EFFORTS.standard) * inst.P * inst.D);
    const opt = yield* optimize(inst, feas.masks, project.weights, targets, rng.fork('optimize'), {
      now,
      deadline,
      iterations
    });
    meta.iterations = opt.iterations;
    meta.iterationsPlanned = iterations;
    meta.stoppedBy = opt.stoppedBy;
    const score = Score.evaluate(inst, opt.masks, project.weights, targets);
    if (opt.bestScore !== undefined) meta.incrementalScore = Math.round(opt.bestScore * 1000) / 1000;
    meta.elapsedMs = now() - t0;
    return { status: 'ok', masks: opt.masks, rows: M.masksToRows(project, opt.masks, inst), score, meta };
  }

  /** 同步跑完一个生成器（命令行与单测用） */
  function runSync(gen, onProgress) {
    let r = gen.next();
    while (!r.done) {
      if (onProgress) onProgress(r.value);
      r = gen.next();
    }
    return r.value;
  }

  return { solve, feasible, optimize, createSearch, runSync, luby };
});
