/* Web Worker 入口：在后台线程里跑求解 / 诊断（与主线程分片执行用同一份纯逻辑代码）
 * 每 50 毫秒交还一次事件循环，这样「停止」消息能及时收到。
 */
/* global importScripts */
importScripts(
  'core/time.js',
  'core/prng.js',
  'core/model.js',
  'core/score.js',
  'core/solver.js',
  'core/validator.js',
  'core/diagnose.js'
);

(function () {
  'use strict';
  let current = null;

  function start(msg) {
    let gen;
    try {
      gen =
        msg.task === 'solve'
          ? self.ShiftSolver.solve(msg.payload.project, msg.payload.opts)
          : self.ShiftDiagnose.diagnose(msg.payload.project, msg.payload.opts);
    } catch (e) {
      self.postMessage({ type: 'error', message: String((e && e.message) || e) });
      return;
    }
    current = { gen, stop: false };
    const job = current;
    const step = () => {
      const t0 = Date.now();
      let r;
      let last = null;
      try {
        do {
          r = job.gen.next(job.stop ? 'stop' : undefined);
          if (!r.done) last = r.value;
        } while (!r.done && Date.now() - t0 < 50);
      } catch (e) {
        self.postMessage({ type: 'error', message: String((e && e.message) || e) });
        current = null;
        return;
      }
      if (r.done) {
        self.postMessage({ type: 'done', result: r.value });
        current = null;
      } else {
        if (last) self.postMessage({ type: 'progress', progress: last });
        setTimeout(step, 0);
      }
    };
    step();
  }

  self.onmessage = (ev) => {
    const m = ev.data || {};
    if (m.type === 'run') start(m);
    else if (m.type === 'stop' && current) current.stop = true;
  };
  self.postMessage({ type: 'ready' });
})();
