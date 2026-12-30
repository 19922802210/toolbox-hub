/**
 * 关系图谱：力导向布局（自己实现）与图数据构建。
 *
 * 力学模型（思路与 d3-force 一致，参数针对笔记图谱调过）：
 * - 斥力：所有节点两两相斥，大小与距离成反比；用 Barnes-Hut 四叉树近似，远处的一团节点当成一个质点，
 *   每步复杂度 O(n log n)，1000 个节点每步只需几毫秒。
 * - 弹簧：有链接的两个节点之间按理想长度拉近或推开；度数大的节点分到的位移更少，避免中心节点乱跳。
 * - 向心力：把所有节点轻轻拉向原点，孤立节点不会飞走。
 * - 阻尼：每步速度乘 (1 - velocityDecay)；整体「温度」alpha 按指数衰减，降到 alphaMin 以下视为稳定。
 * 数值保护：最小距离、速度上限、重合点确定性抖动、NaN 复位。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KBGraph = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULTS = {
    repulsion: 260,
    linkDistance: 60,
    linkStrength: 0.6,
    gravity: 0.045,
    velocityDecay: 0.4,
    theta: 0.9,
    alphaDecay: 1 - Math.pow(0.001, 1 / 300),
    alphaMin: 0.002,
    distanceMin: 6,
    maxSpeed: 80
  };

  /** 确定性的小扰动（避免重合点之间的力为 0 / NaN）。 */
  function jiggle(i, j) {
    const s = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453;
    return (s - Math.floor(s) - 0.5) * 1e-3 || 1e-4;
  }

  /**
   * 创建一个力导向模拟。
   * @param {{x?: number, y?: number}[]} nodes 可带初始坐标
   * @param {{source: number, target: number}[]} edges 下标
   * @param {object} [options] 见 DEFAULTS
   */
  function createSimulation(nodes, edges, options) {
    const o = Object.assign({}, DEFAULTS, options || {});
    const n = nodes.length;
    const x = new Float64Array(n);
    const y = new Float64Array(n);
    const vx = new Float64Array(n);
    const vy = new Float64Array(n);
    const fixed = new Uint8Array(n);
    const fx = new Float64Array(n);
    const fy = new Float64Array(n);
    const degree = new Uint32Array(n);

    // 初始位置：给了就用，否则按向日葵螺旋（均匀、确定）
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i++) {
      const nd = nodes[i] || {};
      if (Number.isFinite(nd.x) && Number.isFinite(nd.y)) {
        x[i] = nd.x;
        y[i] = nd.y;
      } else {
        const r = 12 * Math.sqrt(0.5 + i);
        x[i] = r * Math.cos(i * golden);
        y[i] = r * Math.sin(i * golden);
      }
    }

    // 边：去掉非法下标与自环，合并重复边
    const seen = new Set();
    const src = [];
    const dst = [];
    for (const e of edges || []) {
      const s = e.source;
      const t = e.target;
      if (!(s >= 0 && s < n && t >= 0 && t < n) || s === t) continue;
      const key = s < t ? s + ',' + t : t + ',' + s;
      if (seen.has(key)) continue;
      seen.add(key);
      src.push(s);
      dst.push(t);
      degree[s]++;
      degree[t]++;
    }
    const m = src.length;
    const bias = new Float64Array(m);
    const strength = new Float64Array(m);
    function computeLinkParams() {
      for (let k = 0; k < m; k++) {
        const ds = degree[src[k]];
        const dt = degree[dst[k]];
        bias[k] = ds / (ds + dt);
        strength[k] = o.linkStrength / Math.min(ds, dt);
      }
    }
    computeLinkParams();

    // 四叉树（数组存储，避免每步创建大量对象）
    const cap = Math.max(16, n * 4 + 16);
    let cX0 = new Float64Array(cap);
    let cY0 = new Float64Array(cap);
    let cSize = new Float64Array(cap);
    let cMass = new Float64Array(cap);
    let cCx = new Float64Array(cap);
    let cCy = new Float64Array(cap);
    let cChild = new Int32Array(cap * 4);
    let cPoint = new Int32Array(cap);
    const pNext = new Int32Array(n);
    let cells = 0;

    function grow() {
      const nc = cX0.length * 2;
      const g = (arr, len) => {
        const a = new arr.constructor(len);
        a.set(arr);
        return a;
      };
      cX0 = g(cX0, nc);
      cY0 = g(cY0, nc);
      cSize = g(cSize, nc);
      cMass = g(cMass, nc);
      cCx = g(cCx, nc);
      cCy = g(cCy, nc);
      cPoint = g(cPoint, nc);
      cChild = g(cChild, nc * 4);
    }

    function newCell(x0, y0, size) {
      if (cells >= cX0.length) grow();
      const c = cells++;
      cX0[c] = x0;
      cY0[c] = y0;
      cSize[c] = size;
      cMass[c] = 0;
      cCx[c] = 0;
      cCy[c] = 0;
      cPoint[c] = -1;
      cChild[c * 4] = cChild[c * 4 + 1] = cChild[c * 4 + 2] = cChild[c * 4 + 3] = -1;
      return c;
    }

    function quadrant(c, px, py) {
      const h = cSize[c] / 2;
      return (px >= cX0[c] + h ? 1 : 0) + (py >= cY0[c] + h ? 2 : 0);
    }

    function childCell(c, q) {
      let ch = cChild[c * 4 + q];
      if (ch < 0) {
        const h = cSize[c] / 2;
        ch = newCell(cX0[c] + (q & 1 ? h : 0), cY0[c] + (q & 2 ? h : 0), h);
        cChild[c * 4 + q] = ch;
      }
      return ch;
    }

    function isLeaf(c) {
      const b = c * 4;
      return cChild[b] < 0 && cChild[b + 1] < 0 && cChild[b + 2] < 0 && cChild[b + 3] < 0;
    }

    function buildTree() {
      cells = 0;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < n; i++) {
        if (x[i] < minX) minX = x[i];
        if (x[i] > maxX) maxX = x[i];
        if (y[i] < minY) minY = y[i];
        if (y[i] > maxY) maxY = y[i];
      }
      const size = Math.max(maxX - minX, maxY - minY, 1) * 1.0001 + 1e-6;
      const root = newCell(minX, minY, size);
      for (let i = 0; i < n; i++) {
        pNext[i] = -1;
        let c = root;
        for (let depth = 0; ; depth++) {
          if (isLeaf(c)) {
            const p = cPoint[c];
            if (p < 0) {
              cPoint[c] = i;
              break;
            }
            // 重合或过深：挂到同一个叶子的链表上
            if ((Math.abs(x[p] - x[i]) < 1e-9 && Math.abs(y[p] - y[i]) < 1e-9) || depth > 48) {
              pNext[i] = pNext[p];
              pNext[p] = i;
              break;
            }
            // 分裂：把原有点（及其链表）移到子格
            cPoint[c] = -1;
            const ch = childCell(c, quadrant(c, x[p], y[p]));
            cPoint[ch] = p;
          }
          c = childCell(c, quadrant(c, x[i], y[i]));
        }
      }
      // 自底向上累计质量和质心（子格的下标总比父格大，倒序遍历即可）
      for (let c = cells - 1; c >= 0; c--) {
        if (isLeaf(c)) {
          let mass = 0;
          let sx = 0;
          let sy = 0;
          for (let p = cPoint[c]; p >= 0; p = pNext[p]) {
            mass++;
            sx += x[p];
            sy += y[p];
          }
          cMass[c] = mass;
          if (mass) {
            cCx[c] = sx / mass;
            cCy[c] = sy / mass;
          }
        } else {
          let mass = 0;
          let sx = 0;
          let sy = 0;
          for (let q = 0; q < 4; q++) {
            const ch = cChild[c * 4 + q];
            if (ch < 0 || !cMass[ch]) continue;
            mass += cMass[ch];
            sx += cCx[ch] * cMass[ch];
            sy += cCy[ch] * cMass[ch];
          }
          cMass[c] = mass;
          if (mass) {
            cCx[c] = sx / mass;
            cCy[c] = sy / mass;
          }
        }
      }
      return root;
    }

    const stack = new Int32Array(Math.max(64, cap));
    let stackArr = stack;

    /** 计算节点 i 受到的斥力（不乘 alpha），写入 out。approx=false 时退化为精确两两计算。 */
    function repulsionOn(i, root, out) {
      let ax = 0;
      let ay = 0;
      const k = o.repulsion;
      const dmin2 = o.distanceMin * o.distanceMin;
      const theta2 = o.theta * o.theta;
      let sp = 0;
      if (stackArr.length < cells) stackArr = new Int32Array(cells * 2);
      stackArr[sp++] = root;
      while (sp > 0) {
        const c = stackArr[--sp];
        if (!cMass[c]) continue;
        if (isLeaf(c)) {
          for (let p = cPoint[c]; p >= 0; p = pNext[p]) {
            if (p === i) continue;
            let dx = x[i] - x[p];
            let dy = y[i] - y[p];
            if (dx === 0 && dy === 0) {
              dx = jiggle(i, p);
              dy = jiggle(p, i);
            }
            let d2 = dx * dx + dy * dy;
            if (d2 < dmin2) d2 = dmin2;
            ax += (dx * k) / d2;
            ay += (dy * k) / d2;
          }
          continue;
        }
        const dx = x[i] - cCx[c];
        const dy = y[i] - cCy[c];
        const d2raw = dx * dx + dy * dy;
        if ((cSize[c] * cSize[c]) / theta2 < d2raw) {
          const d2 = d2raw < dmin2 ? dmin2 : d2raw;
          ax += (dx * k * cMass[c]) / d2;
          ay += (dy * k * cMass[c]) / d2;
        } else {
          for (let q = 0; q < 4; q++) {
            const ch = cChild[c * 4 + q];
            if (ch >= 0) {
              if (sp >= stackArr.length) {
                const ns = new Int32Array(stackArr.length * 2);
                ns.set(stackArr);
                stackArr = ns;
              }
              stackArr[sp++] = ch;
            }
          }
        }
      }
      out[0] = ax;
      out[1] = ay;
    }

    let alpha = 1;
    let alphaTarget = 0;
    const tmp = [0, 0];

    function step() {
      alpha += (alphaTarget - alpha) * o.alphaDecay;
      // 弹簧
      for (let k = 0; k < m; k++) {
        const s = src[k];
        const t = dst[k];
        let dx = x[t] + vx[t] - x[s] - vx[s];
        let dy = y[t] + vy[t] - y[s] - vy[s];
        if (dx === 0 && dy === 0) {
          dx = jiggle(s, t);
          dy = jiggle(t, s);
        }
        let l = Math.sqrt(dx * dx + dy * dy);
        l = ((l - o.linkDistance) / l) * alpha * strength[k];
        dx *= l;
        dy *= l;
        const b = bias[k];
        vx[t] -= dx * b;
        vy[t] -= dy * b;
        vx[s] += dx * (1 - b);
        vy[s] += dy * (1 - b);
      }
      // 斥力
      if (n > 1 && o.repulsion > 0) {
        const root = buildTree();
        for (let i = 0; i < n; i++) {
          repulsionOn(i, root, tmp);
          vx[i] += tmp[0] * alpha;
          vy[i] += tmp[1] * alpha;
        }
      }
      // 向心力 + 积分
      const decay = 1 - o.velocityDecay;
      const vmax = o.maxSpeed;
      for (let i = 0; i < n; i++) {
        if (fixed[i]) {
          x[i] = fx[i];
          y[i] = fy[i];
          vx[i] = vy[i] = 0;
          continue;
        }
        vx[i] += -x[i] * o.gravity * alpha;
        vy[i] += -y[i] * o.gravity * alpha;
        vx[i] *= decay;
        vy[i] *= decay;
        const sp = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
        if (sp > vmax) {
          vx[i] = (vx[i] / sp) * vmax;
          vy[i] = (vy[i] / sp) * vmax;
        }
        x[i] += vx[i];
        y[i] += vy[i];
        if (!Number.isFinite(x[i]) || !Number.isFinite(y[i])) {
          x[i] = jiggle(i, 1) * 1000;
          y[i] = jiggle(1, i) * 1000;
          vx[i] = vy[i] = 0;
        }
      }
    }

    return {
      n,
      m,
      x,
      y,
      vx,
      vy,
      degree,
      edges: { src, dst },
      options: o,
      /** 前进 count 步（默认 1） */
      tick(count) {
        const c = count == null ? 1 : count;
        for (let i = 0; i < c; i++) step();
        return this;
      },
      get alpha() {
        return alpha;
      },
      set alpha(v) {
        alpha = v;
      },
      set alphaTarget(v) {
        alphaTarget = v;
      },
      get alphaTarget() {
        return alphaTarget;
      },
      /** 重新加热（拖动节点、改参数后调用） */
      reheat(a) {
        alpha = Math.max(alpha, a == null ? 0.5 : a);
        return this;
      },
      isStable() {
        return alpha < o.alphaMin && alphaTarget === 0;
      },
      fix(i, px, py) {
        if (i < 0 || i >= n) return;
        fixed[i] = 1;
        fx[i] = px;
        fy[i] = py;
        x[i] = px;
        y[i] = py;
      },
      unfix(i) {
        if (i >= 0 && i < n) fixed[i] = 0;
      },
      setOptions(partial) {
        Object.assign(o, partial || {});
        computeLinkParams();
      },
      /** 动能：Σ v²（用于测试收敛） */
      energy() {
        let e = 0;
        for (let i = 0; i < n; i++) e += vx[i] * vx[i] + vy[i] * vy[i];
        return e;
      },
      /** 精确势能（O(n²)，仅测试用）：弹簧 + 斥力（-k·ln d 的势）+ 向心 */
      potential() {
        let e = 0;
        for (let k = 0; k < m; k++) {
          const dx = x[dst[k]] - x[src[k]];
          const dy = y[dst[k]] - y[src[k]];
          const d = Math.sqrt(dx * dx + dy * dy);
          e += 0.5 * strength[k] * (d - o.linkDistance) * (d - o.linkDistance);
        }
        for (let i = 0; i < n; i++) {
          for (let j = i + 1; j < n; j++) {
            const dx = x[i] - x[j];
            const dy = y[i] - y[j];
            const d = Math.max(o.distanceMin, Math.sqrt(dx * dx + dy * dy));
            e -= o.repulsion * Math.log(d);
          }
          e += 0.5 * o.gravity * (x[i] * x[i] + y[i] * y[i]);
        }
        return e;
      },
      /** 当前包围盒 */
      bounds() {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (let i = 0; i < n; i++) {
          if (x[i] < minX) minX = x[i];
          if (x[i] > maxX) maxX = x[i];
          if (y[i] < minY) minY = y[i];
          if (y[i] > maxY) maxY = y[i];
        }
        if (!n) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
        return { minX, minY, maxX, maxY };
      },
      /** Barnes-Hut 近似的斥力（测试用：与精确值比较） */
      approxRepulsion(i) {
        const root = buildTree();
        const out = [0, 0];
        repulsionOn(i, root, out);
        return out;
      },
      /** 精确斥力（测试用） */
      exactRepulsion(i) {
        let ax = 0;
        let ay = 0;
        const dmin2 = o.distanceMin * o.distanceMin;
        for (let p = 0; p < n; p++) {
          if (p === i) continue;
          let dx = x[i] - x[p];
          let dy = y[i] - y[p];
          if (dx === 0 && dy === 0) {
            dx = jiggle(i, p);
            dy = jiggle(p, i);
          }
          let d2 = dx * dx + dy * dy;
          if (d2 < dmin2) d2 = dmin2;
          ax += (dx * o.repulsion) / d2;
          ay += (dy * o.repulsion) / d2;
        }
        return [ax, ay];
      }
    };
  }

  /**
   * 从笔记与链接索引构建图数据。
   * @param {{id: string, title: string, folder?: string, tags?: string[]}[]} notes 未删除的笔记
   * @param {{source: string, target: string}[]} edges 已解析的边（笔记 ID）
   * @param {{showOrphans?: boolean, unresolved?: {key: string, title: string, sources: string[]}[], filter?: (note) => boolean}} [opts]
   * @returns {{nodes: {id: string, title: string, ghost: boolean, degree: number, folder: string, tags: string[]}[], edges: {source: number, target: number}[]}}
   */
  function buildGraph(notes, edges, opts) {
    const o = opts || {};
    const filter = o.filter || (() => true);
    const kept = notes.filter(filter);
    const idx = new Map();
    const nodes = [];
    for (const nt of kept) {
      idx.set(nt.id, nodes.length);
      nodes.push({ id: nt.id, title: nt.title, ghost: false, degree: 0, folder: nt.folder || '', tags: nt.tags || [] });
    }
    const out = [];
    const seen = new Set();
    const addEdge = (a, b) => {
      if (a === undefined || b === undefined || a === b) return;
      const key = a < b ? a + ',' + b : b + ',' + a;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ source: a, target: b });
      nodes[a].degree++;
      nodes[b].degree++;
    };
    for (const e of edges) addEdge(idx.get(e.source), idx.get(e.target));
    if (o.unresolved) {
      for (const u of o.unresolved) {
        const srcs = u.sources.map((s) => idx.get(s)).filter((v) => v !== undefined);
        if (!srcs.length) continue;
        const gi = nodes.length;
        nodes.push({ id: 'ghost:' + u.key, title: u.title, ghost: true, degree: 0, folder: '', tags: [] });
        for (const s of srcs) addEdge(s, gi);
      }
    }
    if (o.showOrphans === false) {
      const keep = nodes.map((nd) => nd.degree > 0);
      const remap = new Map();
      const nodes2 = [];
      nodes.forEach((nd, i) => {
        if (keep[i]) {
          remap.set(i, nodes2.length);
          nodes2.push(nd);
        }
      });
      return {
        nodes: nodes2,
        edges: out.map((e) => ({ source: remap.get(e.source), target: remap.get(e.target) }))
      };
    }
    return { nodes, edges: out };
  }

  /**
   * 以 start 为中心的 depth 度邻居（无向）。
   * @param {(id: string) => Iterable<string>} neighborsOf
   * @param {string} start
   * @param {number} depth 1~3
   * @returns {Map<string, number>} id → 距离
   */
  function neighborhood(neighborsOf, start, depth) {
    const dist = new Map([[start, 0]]);
    let frontier = [start];
    for (let d = 1; d <= depth && frontier.length; d++) {
      const next = [];
      for (const id of frontier) {
        for (const nb of neighborsOf(id)) {
          if (!dist.has(nb)) {
            dist.set(nb, d);
            next.push(nb);
          }
        }
      }
      frontier = next;
    }
    return dist;
  }

  /** 节点半径：按连接数开方增长。 */
  function nodeRadius(degree) {
    return 3.5 + Math.sqrt(degree || 0) * 2.1;
  }

  return { DEFAULTS, createSimulation, buildGraph, neighborhood, nodeRadius };
});
