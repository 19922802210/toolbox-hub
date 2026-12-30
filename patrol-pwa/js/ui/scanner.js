/**
 * 扫码打卡：浏览器支持 BarcodeDetector（且支持 qr_code）并能打开摄像头时才可用；
 * 不支持时界面隐藏「扫码」按钮，改用列表选择或输入点位编码。
 */
(function (root) {
  'use strict';

  const UI = root.PatrolUI;
  const App = root.PatrolApp;

  let supportPromise = null;

  /** 是否支持扫码（结果缓存） */
  function isSupported() {
    if (!supportPromise) {
      supportPromise = (async () => {
        if (!('BarcodeDetector' in root)) return false;
        if (!root.navigator.mediaDevices || !root.navigator.mediaDevices.getUserMedia) return false;
        try {
          const formats = await root.BarcodeDetector.getSupportedFormats();
          return formats.includes('qr_code');
        } catch (e) {
          return false;
        }
      })();
    }
    return supportPromise;
  }

  /**
   * 打开摄像头扫一次二维码。
   * @returns {Promise<string|null>} 识别到的文本；取消或失败返回 null（失败时已提示）
   */
  async function scan() {
    const t = App.t;
    let stream = null;
    let stopped = false;
    const d = UI.openDialog({
      title: t('scan.title'),
      size: 'md',
      body: UI.html`<div class="scanner"><video class="scanner-video" playsinline muted></video><div class="scanner-frame" aria-hidden="true"></div></div><p class="muted small scanner-hint" role="status">${t(
        'scan.hint'
      )}</p>`,
      actions: UI.html`<button type="button" class="btn btn-ghost" data-dialog="close">${t('common.cancel')}</button>`
    });
    const stop = () => {
      stopped = true;
      if (stream) stream.getTracks().forEach((tr) => tr.stop());
      stream = null;
    };
    d.result.then(stop);
    try {
      stream = await root.navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
    } catch (e) {
      d.close(null);
      UI.toast(t(e && e.name === 'NotAllowedError' ? 'scan.denied' : 'scan.noCamera'), { type: 'error' });
      return null;
    }
    if (stopped) {
      stop();
      return null;
    }
    const video = UI.$('video', d.el);
    video.srcObject = stream;
    try {
      await video.play();
    } catch (e) {
      // 自动播放被拦截时，用户点一下画面也能继续
    }
    const detector = new root.BarcodeDetector({ formats: ['qr_code'] });
    // stopped 由关闭扫描框时修改，用函数读取，循环每次都拿到最新值
    const isStopped = () => stopped;
    const loop = async () => {
      while (!isStopped()) {
        try {
          if (video.readyState >= 2) {
            const codes = await detector.detect(video);
            if (codes && codes.length && codes[0].rawValue) {
              d.close(codes[0].rawValue);
              return;
            }
          }
        } catch (e) {
          // 偶发的识别错误忽略，继续下一帧
        }
        await new Promise((r) => setTimeout(r, 220));
      }
    };
    loop();
    const value = await d.result;
    stop();
    return value || null;
  }

  root.PatrolScanner = { isSupported, scan };
})(typeof self !== 'undefined' ? self : this);
