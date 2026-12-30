/* global Component */
/**
 * 三态容器：一个属性切换「加载 / 空 / 错误 / 断网 / 正常」，正常时显示插槽内容。
 *
 *   <dl-state status="{{status}}" skeleton="list" empty-title="还没有记录" empty-action="新建"
 *             error-desc="{{errorMsg}}" error-code="{{errorCode}}" bind:action="onCreate" bind:retry="load">
 *     …正常内容…
 *   </dl-state>
 *
 * status：loading / empty / error / offline / ready（默认 ready）
 */
Component({
  properties: {
    status: { type: String, value: 'ready' },
    skeleton: { type: String, value: 'list' },
    skeletonCount: { type: Number, value: 4 },
    emptyIcon: { type: String, value: 'inbox' },
    emptyTitle: { type: String, value: '' },
    emptyDesc: { type: String, value: '' },
    emptyAction: { type: String, value: '' },
    errorTitle: { type: String, value: '' },
    errorDesc: { type: String, value: '' },
    errorCode: { type: String, value: '' },
    retryText: { type: String, value: '' },
    compact: { type: Boolean, value: false }
  },
  methods: {
    onAction() {
      this.triggerEvent('action');
    },
    onRetry() {
      this.triggerEvent('retry');
    }
  }
});
