/* 运行求解 / 诊断：优先放进 Web Worker；浏览器不允许时（例如 Chrome 双击打开的 file:// 页面）
 * 退回主线程分片执行：每片只算十几毫秒，再把控制权交还浏览器，界面不会卡死。
 * 两种方式跑的是同一份纯逻辑代码，结果完全相同（同一种子 → 同一排班）。
 */
(function (root) {
  'use strict';

  const SLICE_MS = 14;
  const READY_TIMEOUT_MS = 3000;
  let workerBroken = false; // 本页面里 Worker 启动失败过就不再尝试

  function makeGen(task, payload) {
    if (task === 'solve') return root.ShiftSolver.solve(payload.project, payload.opts);
    if (task === 'diagnose') return root.ShiftDiagnose.diagnose(payload.project, payload.opts);
    throw new Error('unknown task ' + task);
  }

  /** 主线程分片执行 */
  function runMain(task, payload, onProgress) {
    let stopRequested = false;
    let gen;
    const promise = new Promise((resolve, reject) => {
      try {
        gen = makeGen(task, payload);
      } catch (e) {
        reject(e);
        return;
      }
      const step = () => {
        const t0 = performance.now();
        let r;
        let last = null;
        try {
          do {
            r = gen.next(stopRequested ? 'stop' : undefined);
            if (!r.done) last = r.value;
          } while (!r.done && performance.now() - t0 < SLICE_MS);
        } catch (e) {
          reject(e);
          return;
        }
        if (last) onProgress(last, 'main');
        if (r.done) resolve(r.value);
        else setTimeout(step, 0);
      };
      setTimeout(step, 0);
    });
    return {
      engine: 'main',
      promise,
      stop() {
        stopRequested = true;
      }
    };
  }

  /** Web Worker 执行；启动失败时自动改用主线程 */
  function runWorker(task, payload, onProgress) {
    let worker;
    let settled = false;
    let fallback = null;
    let stopRequested = false;
    let readyTimer = null;
    const handle = { engine: 'worker', promise: null, stop: null };
    handle.promise = new Promise((resolve, reject) => {
      const toMain = () => {
        workerBroken = true;
        clearTimeout(readyTimer);
        try {
          if (worker) worker.terminate();
        } catch (e) {
          // 忽略
        }
        handle.engine = 'main';
        fallback = runMain(task, payload, onProgress);
        if (stopRequested) fallback.stop();
        fallback.promise.then(resolve, reject);
      };
      try {
        worker = new Worker('js/worker.js');
      } catch (e) {
        toMain();
        return;
      }
      let ready = false;
      readyTimer = setTimeout(() => {
        if (!ready) toMain();
      }, READY_TIMEOUT_MS);
      worker.onmessage = (ev) => {
        const m = ev.data || {};
        if (m.type === 'ready') {
          ready = true;
          clearTimeout(readyTimer);
          worker.postMessage({ type: 'run', task, payload });
          if (stopRequested) worker.postMessage({ type: 'stop' });
        } else if (m.type === 'progress') onProgress(m.progress, 'worker');
        else if (m.type === 'done') {
          settled = true;
          worker.terminate();
          resolve(m.result);
        } else if (m.type === 'error') {
          settled = true;
          worker.terminate();
          reject(new Error(m.message || 'worker error'));
        }
      };
      worker.onerror = (ev) => {
        if (ev && ev.preventDefault) ev.preventDefault();
        if (settled) return;
        if (!ready) toMain();
        else {
          settled = true;
          worker.terminate();
          reject(new Error((ev && ev.message) || 'worker error'));
        }
      };
    });
    handle.stop = () => {
      stopRequested = true;
      if (fallback) fallback.stop();
      else if (worker) worker.postMessage({ type: 'stop' });
    };
    return handle;
  }

  /**
   * 运行一个任务。
   * @param {'solve'|'diagnose'} task
   * @param {{project: object, opts: object}} payload
   * @param {{onProgress: function(object, string)}} handlers
   * @returns {{promise: Promise<object>, stop: function, engine: string}}
   */
  function run(task, payload, handlers) {
    const onProgress = (handlers && handlers.onProgress) || function () {};
    if (workerBroken || typeof Worker === 'undefined') return runMain(task, payload, onProgress);
    return runWorker(task, payload, onProgress);
  }

  root.ShiftEngine = {
    run,
    get workerAvailable() {
      return !workerBroken && typeof Worker !== 'undefined';
    }
  };
})(window);
