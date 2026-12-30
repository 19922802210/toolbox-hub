# 第三方库来源 / Third-party sources

| 文件 | 库与版本 | 许可证 | 来源 URL | SHA-256 |
|---|---|---|---|---|
| `xlsx.full.min.js` | SheetJS Community Edition 0.20.3 | Apache-2.0 | https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js | `cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41` |
| `SheetJS.LICENSE.txt` | SheetJS 0.20.3 许可证原文 | Apache-2.0 | https://cdn.sheetjs.com/xlsx-0.20.3/package/LICENSE | `4d2a38ac35cda06a555c84074a819d413339cd3691b822cae50f8f322fe01f64` |

- 下载并核对日期：2026-12-30。文件未做任何修改。
- 0.20.3 修复了 0.18.5 中的原型污染（CVE-2023-30533，0.19.3 修复）和 ReDoS（CVE-2024-22363，0.20.2 修复）。官方公告：https://cdn.sheetjs.com/advisories/CVE-2023-30533 、https://cdn.sheetjs.com/advisories/CVE-2024-22363 （2026-12-30 核对）。
- SheetJS 从 0.18.x 之后不再在 npm 公共源发布新版本，官方发布渠道是 cdn.sheetjs.com，因此直接从官方 CDN 取文件放在本目录，运行时不联网。
- 核对方法：`sha256sum lib/xlsx.full.min.js`，或在 Node 中 `require('./lib/xlsx.full.min.js').version` 应为 `0.20.3`。
