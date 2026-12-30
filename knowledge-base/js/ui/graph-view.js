/**
 * 关系图谱的 Canvas 渲染与交互：缩放（滚轮 / 双指）、平移、拖动节点、悬停高亮邻居、点击打开笔记。
 * 布局计算交给 KBGraph.createSimulation；模拟稳定后停止动画循环，不空耗 CPU。
 */
(function () {
  'use strict';
  const G = window.KBGraph;

  const PALETTE_LIGHT = [
    '#3b6fd8',
    '#d9622b',
    '#2e9b62',
    '#a24bc9',
    '#c99a12',
    '#d64a7a',
    '#1f9aa8',
    '#6b7b2a',
    '#8a5a3c',
    '#5a63d8'
  ];
  const PALETTE_DARK = [
    '#7aa2ff',
    '#ff9b6b',
    '#5fd39a',
    '#cd8cf0',
    '#f0c84a',
    '#ff86ad',
    '#5bd0dc',
    '#b4c86a',
    '#d09a76',
    '#9aa1ff'
  ];

  function cssVar(name, fallback) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }

  class GraphView {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {{onOpen: (id: string, ghost: boolean) => void, onHover?: (node: object|null) => void, labels?: 'auto'|'always', centerId?: string}} opts
     */
    constructor(canvas, opts) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.o = opts;
      this.nodes = [];
      this.edges = [];
      this.adj = [];
      this.sim = null;
      this.k = 1;
      this.tx = 0;
      this.ty = 0;
      this.hover = -1;
      this.highlight = -1;
      this.drag = null;
      this.pointers = new Map();
      this.raf = 0;
      this.dirty = true;
      this.groupColor = new Map();
      this.colorBy = 'folder';
      this.fitted = false;
      this.forces = {};
      this.reduced = window.KBDom.reducedMotion();
      this.bind();
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(canvas);
      this.resize();
    }

    bind() {
      const c = this.canvas;
      c.addEventListener('pointerdown', (e) => this.onDown(e));
      c.addEventListener('pointermove', (e) => this.onMove(e));
      c.addEventListener('pointerup', (e) => this.onUp(e));
      c.addEventListener('pointercancel', (e) => this.onUp(e));
      c.addEventListener('pointerleave', () => {
        if (!this.drag && this.hover !== -1) {
          this.hover = -1;
          this.request();
          if (this.o.onHover) this.o.onHover(null);
        }
      });
      c.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          const f = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015));
          this.zoomAt(e.offsetX, e.offsetY, f);
        },
        { passive: false }
      );
      c.addEventListener('keydown', (e) => this.onKey(e));
    }

    /**
     * 设置图数据。
     * @param {{nodes: object[], edges: {source: number, target: number}[]}} data
     * @param {{colorBy?: string, forces?: object, keep?: Map<string, {x: number, y: number}>}} [opts]
     */
    setData(data, opts) {
      const o = opts || {};
      const keep = o.keep || this.positions();
      this.nodes = data.nodes.map((n) => {
        const p = keep.get(n.id);
        return Object.assign({}, n, p ? { x: p.x, y: p.y } : {});
      });
      this.edges = data.edges;
      this.adj = this.nodes.map(() => new Set());
      for (const e of this.edges) {
        this.adj[e.source].add(e.target);
        this.adj[e.target].add(e.source);
      }
      if (o.colorBy) this.colorBy = o.colorBy;
      if (o.forces) this.forces = Object.assign({}, this.forces, o.forces);
      this.assignColors();
      const hadPositions = this.nodes.some((n) => Number.isFinite(n.x));
      this.sim = G.createSimulation(this.nodes, this.edges, this.forces);
      if (hadPositions) this.sim.alpha = 0.35;
      this.hover = -1;
      this.highlight = this.nodes.findIndex((n) => n.id === this.o.centerId);
      this.fitted = false;
      if (this.reduced) {
        // 减少动态效果：直接算到稳定再画
        for (let i = 0; i < 400 && !this.sim.isStable(); i++) this.sim.tick();
        this.fit();
      }
      this.request();
    }

    setForces(forces) {
      this.forces = Object.assign({}, this.forces, forces);
      if (this.sim) {
        this.sim.setOptions(this.forces);
        this.sim.reheat(0.5);
        if (this.reduced) for (let i = 0; i < 300 && !this.sim.isStable(); i++) this.sim.tick();
        this.request();
      }
    }

    setColorBy(mode) {
      this.colorBy = mode;
      this.assignColors();
      this.request();
    }

    /** 按文件夹（第一级）或第一个标签分组着色。 */
    assignColors() {
      this.groupColor = new Map();
      const counts = new Map();
      for (const n of this.nodes) {
        n.group = this.groupOf(n);
        if (n.group) counts.set(n.group, (counts.get(n.group) || 0) + 1);
      }
      [...counts.entries()].sort((a, b) => b[1] - a[1]).forEach(([g], i) => this.groupColor.set(g, i));
    }

    groupOf(n) {
      if (n.ghost) return '';
      if (this.colorBy === 'folder') return (n.folder || '').split('/')[0];
      if (this.colorBy === 'tag') return (n.tags && n.tags[0] ? String(n.tags[0]).split('/')[0] : '').toLowerCase();
      return '';
    }

    /** 图例：[{group, color, count}] */
    legend() {
      const counts = new Map();
      for (const n of this.nodes) if (n.group) counts.set(n.group, (counts.get(n.group) || 0) + 1);
      const pal = this.palette();
      return [...this.groupColor.entries()]
        .filter(([g]) => g)
        .map(([g, i]) => ({
          group: g,
          color: i < pal.length ? pal[i] : cssVar('--graph-node', '#8892a6'),
          count: counts.get(g) || 0
        }));
    }

    palette() {
      return document.documentElement.getAttribute('data-theme') === 'dark' ? PALETTE_DARK : PALETTE_LIGHT;
    }

    positions() {
      const m = new Map();
      if (!this.sim) return m;
      this.nodes.forEach((n, i) => m.set(n.id, { x: this.sim.x[i], y: this.sim.y[i] }));
      return m;
    }

    resize() {
      const c = this.canvas;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = c.clientWidth;
      const h = c.clientHeight;
      if (!w || !h) return;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      this.dpr = dpr;
      if (!this.fitted && this.sim && this.sim.isStable()) this.fit();
      this.request();
    }

    /** 缩放平移到能看到全部节点。 */
    fit() {
      if (!this.sim || !this.nodes.length) {
        this.k = 1;
        this.tx = this.canvas.clientWidth / 2;
        this.ty = this.canvas.clientHeight / 2;
        return;
      }
      const b = this.sim.bounds();
      const w = this.canvas.clientWidth || 1;
      const h = this.canvas.clientHeight || 1;
      // 左右多留一些给节点标签
      const padX = Math.min(90, w * 0.12);
      const padY = Math.min(50, h * 0.1);
      const bw = Math.max(b.maxX - b.minX, 1);
      const bh = Math.max(b.maxY - b.minY, 1);
      this.k = Math.min(2.2, Math.max(0.05, Math.min((w - padX * 2) / bw, (h - padY * 2 - 16) / bh)));
      this.tx = w / 2 - ((b.minX + b.maxX) / 2) * this.k;
      this.ty = h / 2 - ((b.minY + b.maxY) / 2) * this.k;
      this.fitted = true;
      this.request();
    }

    zoomAt(sx, sy, f) {
      const k2 = Math.min(6, Math.max(0.05, this.k * f));
      const wx = (sx - this.tx) / this.k;
      const wy = (sy - this.ty) / this.k;
      this.k = k2;
      this.tx = sx - wx * k2;
      this.ty = sy - wy * k2;
      this.fitted = true;
      this.request();
    }

    zoomBy(f) {
      this.zoomAt(this.canvas.clientWidth / 2, this.canvas.clientHeight / 2, f);
    }

    /** 把节点移到画布中央并高亮。返回是否找到。 */
    focusNode(id) {
      const i = this.nodes.findIndex((n) => n.id === id);
      if (i < 0 || !this.sim) return false;
      this.highlight = i;
      this.k = Math.max(this.k, 1.2);
      this.tx = this.canvas.clientWidth / 2 - this.sim.x[i] * this.k;
      this.ty = this.canvas.clientHeight / 2 - this.sim.y[i] * this.k;
      this.fitted = true;
      this.request();
      return true;
    }

    toWorld(sx, sy) {
      return { x: (sx - this.tx) / this.k, y: (sy - this.ty) / this.k };
    }

    /** 屏幕坐标处的节点下标（没有返回 -1）。 */
    hit(sx, sy) {
      if (!this.sim) return -1;
      const p = this.toWorld(sx, sy);
      let best = -1;
      let bestD = Infinity;
      for (let i = 0; i < this.nodes.length; i++) {
        const r = G.nodeRadius(this.nodes[i].degree) + 4 / this.k;
        const dx = this.sim.x[i] - p.x;
        const dy = this.sim.y[i] - p.y;
        const d = dx * dx + dy * dy;
        if (d < r * r && d < bestD) {
          best = i;
          bestD = d;
        }
      }
      return best;
    }

    onDown(e) {
      this.canvas.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: this.k };
        if (this.drag && this.drag.node >= 0) this.sim.unfix(this.drag.node);
        this.drag = null;
        return;
      }
      const i = this.hit(e.offsetX, e.offsetY);
      this.drag = { node: i, sx: e.offsetX, sy: e.offsetY, tx: this.tx, ty: this.ty, moved: false };
      if (i >= 0) {
        const p = this.toWorld(e.offsetX, e.offsetY);
        this.sim.fix(i, p.x, p.y);
      }
    }

    onMove(e) {
      if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (this.pinch && this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const f = (this.pinch.k * (d / Math.max(1, this.pinch.d))) / this.k;
        this.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, f);
        return;
      }
      const d = this.drag;
      if (d) {
        if (Math.hypot(e.offsetX - d.sx, e.offsetY - d.sy) > 4) d.moved = true;
        if (d.node >= 0) {
          const p = this.toWorld(e.offsetX, e.offsetY);
          this.sim.fix(d.node, p.x, p.y);
          if (d.moved && !this.reduced) this.sim.reheat(0.3);
        } else if (d.moved) {
          this.tx = d.tx + (e.offsetX - d.sx);
          this.ty = d.ty + (e.offsetY - d.sy);
          this.fitted = true;
        }
        this.request();
        return;
      }
      const i = this.hit(e.offsetX, e.offsetY);
      if (i !== this.hover) {
        this.hover = i;
        this.canvas.style.cursor = i >= 0 ? 'pointer' : 'grab';
        if (this.o.onHover) this.o.onHover(i >= 0 ? this.nodes[i] : null);
        this.request();
      }
    }

    onUp(e) {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      const d = this.drag;
      this.drag = null;
      if (!d) return;
      if (d.node >= 0) {
        this.sim.unfix(d.node);
        if (!d.moved) {
          const n = this.nodes[d.node];
          this.o.onOpen(n.ghost ? n.title : n.id, n.ghost);
        }
      }
      this.request();
    }

    onKey(e) {
      const step = 60;
      const keys = {
        ArrowLeft: () => (this.tx += step),
        ArrowRight: () => (this.tx -= step),
        ArrowUp: () => (this.ty += step),
        ArrowDown: () => (this.ty -= step),
        '+': () => this.zoomBy(1.25),
        '=': () => this.zoomBy(1.25),
        '-': () => this.zoomBy(0.8),
        0: () => this.fit()
      };
      const fn = keys[e.key];
      if (fn) {
        e.preventDefault();
        fn();
        this.fitted = true;
        this.request();
      } else if (e.key === 'Enter' && this.highlight >= 0) {
        const n = this.nodes[this.highlight];
        this.o.onOpen(n.ghost ? n.title : n.id, n.ghost);
      }
    }

    request() {
      this.dirty = true;
      if (!this.raf) this.raf = requestAnimationFrame(() => this.frame());
    }

    frame() {
      this.raf = 0;
      if (!this.canvas.isConnected) return;
      let animating = false;
      if (this.sim && !this.reduced && (!this.sim.isStable() || this.drag)) {
        this.sim.tick();
        animating = true;
        if (!this.fitted && this.sim.alpha < 0.25) this.fit();
      }
      if (this.dirty || animating) this.draw();
      this.dirty = false;
      if (animating) this.raf = requestAnimationFrame(() => this.frame());
      else if (!this.fitted) this.fit();
    }

    draw() {
      const ctx = this.ctx;
      const c = this.canvas;
      const dpr = this.dpr || 1;
      const w = c.clientWidth;
      const h = c.clientHeight;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (!this.sim || !this.nodes.length) return;
      const sim = this.sim;
      const k = this.k;
      ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * this.tx, dpr * this.ty);
      const focus = this.hover >= 0 ? this.hover : this.highlight;
      const nb = focus >= 0 ? this.adj[focus] : null;
      const lineColor = cssVar('--graph-edge', 'rgba(120,130,150,.35)');
      const accent = cssVar('--accent', '#3b6fd8');
      const nodeColor = cssVar('--graph-node', '#8892a6');
      const ghostColor = cssVar('--graph-ghost', '#b0b7c3');
      const textColor = cssVar('--text', '#222');
      const bg = cssVar('--graph-bg', '#fff');
      const pal = this.palette();

      // 边
      ctx.lineWidth = 1 / k;
      ctx.strokeStyle = lineColor;
      ctx.globalAlpha = focus >= 0 ? 0.35 : 1;
      ctx.beginPath();
      for (const e of this.edges) {
        if (focus >= 0 && (e.source === focus || e.target === focus)) continue;
        ctx.moveTo(sim.x[e.source], sim.y[e.source]);
        ctx.lineTo(sim.x[e.target], sim.y[e.target]);
      }
      ctx.stroke();
      if (focus >= 0) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.6 / k;
        ctx.beginPath();
        for (const e of this.edges) {
          if (e.source !== focus && e.target !== focus) continue;
          ctx.moveTo(sim.x[e.source], sim.y[e.source]);
          ctx.lineTo(sim.x[e.target], sim.y[e.target]);
        }
        ctx.stroke();
      }

      // 节点
      for (let i = 0; i < this.nodes.length; i++) {
        const n = this.nodes[i];
        const r = G.nodeRadius(n.degree);
        const dim = focus >= 0 && i !== focus && !nb.has(i);
        ctx.globalAlpha = dim ? 0.25 : 1;
        ctx.beginPath();
        ctx.arc(sim.x[i], sim.y[i], r, 0, Math.PI * 2);
        if (n.ghost) {
          ctx.fillStyle = bg;
          ctx.fill();
          ctx.setLineDash([2 / k, 2 / k]);
          ctx.strokeStyle = ghostColor;
          ctx.lineWidth = 1.4 / k;
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          const gi = this.groupColor.get(n.group);
          ctx.fillStyle = i === focus ? accent : n.group && gi != null && gi < pal.length ? pal[gi] : nodeColor;
          ctx.fill();
        }
        if (i === this.highlight) {
          ctx.lineWidth = 2.5 / k;
          ctx.strokeStyle = accent;
          ctx.beginPath();
          ctx.arc(sim.x[i], sim.y[i], r + 3.5 / k, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // 标签：放大到一定程度、悬停的节点及其邻居、或「始终显示」
      const always = this.o.labels === 'always';
      const fontPx = 12;
      ctx.font = `${fontPx / k}px ${cssVar('--font-ui', 'sans-serif')}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.lineJoin = 'round';
      for (let i = 0; i < this.nodes.length; i++) {
        const n = this.nodes[i];
        const near = focus >= 0 && (i === focus || nb.has(i));
        const big = n.degree >= 6 && k > 0.55;
        if (!(always || near || k > 1.15 || big)) continue;
        if (focus >= 0 && !near && !always) continue;
        const r = G.nodeRadius(n.degree);
        const label = n.title.length > 24 ? n.title.slice(0, 23) + '…' : n.title;
        ctx.globalAlpha = focus >= 0 && !near ? 0.3 : 1;
        ctx.lineWidth = 3 / k;
        ctx.strokeStyle = bg;
        ctx.strokeText(label, sim.x[i], sim.y[i] + r + 3 / k);
        ctx.fillStyle = n.ghost ? ghostColor : textColor;
        ctx.fillText(label, sim.x[i], sim.y[i] + r + 3 / k);
      }
      ctx.globalAlpha = 1;
    }

    /** 画布上是否画出了东西（测试用：非透明像素数）。 */
    paintedPixels() {
      const { width, height } = this.canvas;
      const data = this.ctx.getImageData(0, 0, width, height).data;
      let n = 0;
      for (let i = 3; i < data.length; i += 16) if (data[i] > 0) n++;
      return n;
    }

    destroy() {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.ro.disconnect();
    }
  }

  window.KBGraphView = { GraphView };
})();
