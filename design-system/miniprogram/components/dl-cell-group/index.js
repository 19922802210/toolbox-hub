/* global Component */
/** 列表分组：<dl-cell-group title="通用" footer="说明文字"><dl-cell … /></dl-cell-group> */
Component({
  properties: {
    title: { type: String, value: '' },
    footer: { type: String, value: '' },
    inset: { type: Boolean, value: true }
  }
});
