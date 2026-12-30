/* 商场物业经营模拟 · 音效：Web Audio 现场合成，不用任何音频文件；默认关闭，玩家打开后才创建 AudioContext */
(function (root) {
  'use strict';

  const Mall = (root.Mall = root.Mall || {});
  const UI = (Mall.UI = Mall.UI || {});

  let ctx = null;
  let enabled = false;

  // 每种提示音：[频率 Hz, 起始秒, 时长秒] 的序列
  const CUES = {
    endMonth: [
      [523.25, 0, 0.12],
      [659.25, 0.1, 0.12],
      [783.99, 0.2, 0.2]
    ],
    event: [
      [440, 0, 0.12],
      [349.23, 0.14, 0.18]
    ],
    good: [
      [659.25, 0, 0.1],
      [987.77, 0.09, 0.16]
    ],
    bad: [
      [311.13, 0, 0.16],
      [233.08, 0.15, 0.22]
    ],
    click: [[880, 0, 0.04]]
  };

  function ensure() {
    if (ctx) return ctx;
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
    } catch (e) {
      ctx = null;
    }
    return ctx;
  }

  function play(name) {
    if (!enabled) return;
    const c = ensure();
    const cue = CUES[name];
    if (!c || !cue) return;
    if (c.state === 'suspended' && c.resume) c.resume();
    const t0 = c.currentTime + 0.01;
    for (const [freq, start, dur] of cue) {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t0 + start);
      gain.gain.exponentialRampToValueAtTime(0.12, t0 + start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + start + dur);
      osc.connect(gain).connect(c.destination);
      osc.start(t0 + start);
      osc.stop(t0 + start + dur + 0.02);
    }
  }

  UI.sound = {
    play,
    setEnabled(v) {
      enabled = !!v;
      if (enabled) play('click');
    },
    get enabled() {
      return enabled;
    },
    CUES
  };
})(typeof self !== 'undefined' ? self : this);
