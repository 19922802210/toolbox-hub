/* global Component */
/**
 * 空状态：<dl-empty icon="calendar-duo" title="还没有排班" desc="新建第一张，或者导入上个月的" action-text="新建排班" bind:action="onCreate" />
 * 接口与 dinglaoban-toolbox 的 dl-empty 一致（icon / title / desc / actionText / theme，事件 action）。
 * 写法要求：说清为什么是空的、下一步做什么；有下一步时一定给按钮。
 */
const ui = require('../../utils/dl-ui');

Component({
  properties: {
    icon: { type: String, value: 'inbox' },
    title: { type: String, value: '' },
    desc: { type: String, value: '' },
    actionText: { type: String, value: '' },
    compact: { type: Boolean, value: false },
    theme: { type: String, value: '' }
  },
  data: { dlt: ui.messages() },
  lifetimes: {
    attached() {
      this._off = ui.onLocaleChange(() => this.setData({ dlt: ui.messages() }));
    },
    detached() {
      if (this._off) this._off();
    }
  },
  methods: {
    onAction() {
      this.triggerEvent('action');
    }
  }
});
