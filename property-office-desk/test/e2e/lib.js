'use strict';
/**
 * 端到端测试的工具函数：查找 Playwright、调用 Python 交叉验证（openpyxl / pymupdf）、PDF 页数、小断言。
 * 这些工具只在 npm run test:e2e 时使用，模块运行和 npm test 都不依赖它们。
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

/**
 * 按顺序查找 playwright-core：环境变量 PLAYWRIGHT_CORE_PATH → require('playwright-core') → require('playwright')。
 * @returns {object|null}
 */
function loadPlaywright() {
  const tries = [];
  if (process.env.PLAYWRIGHT_CORE_PATH) tries.push(process.env.PLAYWRIGHT_CORE_PATH);
  tries.push('playwright-core', 'playwright');
  for (const id of tries) {
    try {
      const pw = require(id);
      if (pw && pw.chromium) return { pw: pw, from: id };
    } catch (e) {
      // 继续找下一个
    }
  }
  return null;
}

const PY_XLSX = String.raw`
import sys, json, warnings
caught = []
def hook(message, category, filename, lineno, file=None, line=None):
    caught.append(str(message))
warnings.showwarning = hook
import openpyxl
wb = openpyxl.load_workbook(sys.argv[1])
out = []
for ws in wb.worksheets:
    rows = []
    for r in ws.iter_rows():
        rows.append([c.value.isoformat() if hasattr(c.value, 'isoformat') else c.value for c in r])
    pr = ws.sheet_properties.pageSetUpPr
    out.append({
        'title': ws.title,
        'rows': rows,
        'freeze': ws.freeze_panes,
        'merged': sorted(str(m) for m in ws.merged_cells.ranges),
        'widths': {k: v.width for k, v in ws.column_dimensions.items()},
        'orientation': ws.page_setup.orientation,
        'paper': ws.page_setup.paperSize,
        'fitToPage': bool(pr and pr.fitToPage),
        'printTitles': ws.print_title_rows,
        'types': sorted(set(c.data_type for r in ws.iter_rows() for c in r if c.value is not None)),
    })
print(json.dumps({'sheets': out, 'warnings': caught}, ensure_ascii=False))
`;

const PY_PDF = String.raw`
import sys, json, pymupdf
doc = pymupdf.open(sys.argv[1])
out = {'pages': doc.page_count, 'info': []}
for p in doc:
    h = p.rect.height
    words = p.get_text('words')
    out['info'].append({
        'w': p.rect.width, 'h': h,
        'text': p.get_text(),
        'top': [w[4] for w in words if w[1] < h * 0.22],
        'bottom': [w[4] for w in words if w[1] > h * 0.9],
    })
if len(sys.argv) > 2 and sys.argv[2]:
    pix = doc[0].get_pixmap(dpi=int(sys.argv[3]))
    pix.save(sys.argv[2])
    s = pix.samples
    n = pix.n
    lum = s[0::n]
    out['mean'] = sum(lum) / len(lum)
    out['darkFraction'] = sum(1 for v in lum if v < 90) / len(lum)
print(json.dumps(out, ensure_ascii=False))
`;

/** 运行一段 Python，返回解析后的 JSON；没有 Python 或缺库时返回 { skipped: 原因 } */
function python(code, args, mod) {
  const exe = process.env.PYTHON || 'python3';
  const probe = spawnSync(exe, ['-c', 'import ' + mod], { encoding: 'utf8' });
  if (probe.error || probe.status !== 0) return { skipped: exe + ' 里没有 ' + mod };
  const r = spawnSync(exe, ['-c', code].concat(args), { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error('Python 出错：' + (r.stderr || r.stdout).slice(0, 2000));
  return JSON.parse(r.stdout);
}

function readXlsxWithOpenpyxl(file) {
  return python(PY_XLSX, [file], 'openpyxl');
}

/** 用 pymupdf 读 PDF；png 非空时把第 1 页渲染成 PNG */
function inspectPdf(file, png, dpi) {
  return python(PY_PDF, [file, png || '', String(dpi || 110)], 'pymupdf');
}

/** 不依赖外部工具的 PDF 页数统计（Chromium 生成的 PDF 不压缩页对象字典） */
function pdfPageCount(buf) {
  return (buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
}

function assert(cond, msg) {
  if (!cond) throw new Error('断言失败：' + msg);
}

function eq(a, b, msg) {
  const x = JSON.stringify(a);
  const y = JSON.stringify(b);
  if (x !== y) throw new Error('断言失败：' + msg + '\n  实际：' + x.slice(0, 600) + '\n  期望：' + y.slice(0, 600));
}

/** 统一单元格：null / undefined / '' 视为空 */
function norm(v) {
  return v === null || v === undefined ? '' : v;
}

/** 比较 SheetJS 与 openpyxl 读出的二维表 */
function sameGrid(a, b) {
  const rows = Math.max(a.length, b.length);
  for (let r = 0; r < rows; r++) {
    const ra = a[r] || [];
    const rb = b[r] || [];
    const cols = Math.max(ra.length, rb.length);
    for (let c = 0; c < cols; c++) {
      if (norm(ra[c]) !== norm(rb[c])) return { r: r + 1, c: c + 1, a: ra[c], b: rb[c] };
    }
  }
  return null;
}

function mkdirp(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function fileKb(f) {
  return Math.round(fs.statSync(f).size / 1024);
}

module.exports = {
  loadPlaywright,
  readXlsxWithOpenpyxl,
  inspectPdf,
  pdfPageCount,
  assert,
  eq,
  norm,
  sameGrid,
  mkdirp,
  fileKb,
  path
};
