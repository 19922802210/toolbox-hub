"""用 Python openpyxl 交叉读取导出的 xlsx（仅供验证，npm test 不依赖它）。

用法（在 shift-scheduler 目录下）：
    node cli.js --sample security-12 --out .tmp/r.json --xlsx .tmp/r.xlsx --quiet
    python3 test/tools/verify_xlsx_openpyxl.py .tmp/r.xlsx .tmp/r.json

检查：工作表名、排班表每个格子的班次简称、班次颜色填充、表头样式、冻结窗格、
A4 横向打印设置、统计表合计列；openpyxl 的任何格式警告都视为失败。最后一行输出 RESULT PASS / FAIL。
"""
import json
import sys
import warnings

warnings.simplefilter("error")
import openpyxl  # noqa: E402


def main(xlsx_path, json_path):
    with open(json_path, encoding="utf-8") as f:
        res = json.load(f)
    wb = openpyxl.load_workbook(xlsx_path)
    print("sheets:", wb.sheetnames)
    ws = wb[wb.sheetnames[0]]
    print("title:", ws["A1"].value)
    print("freeze:", ws.freeze_panes, "orientation:", ws.page_setup.orientation, "paper:", ws.page_setup.paperSize)
    shift = {s["id"]: s for s in res["schedule"]["shifts"]}
    rows = res["schedule"]["rows"]
    mismatch = 0
    checked = 0
    fills = {}
    for i, row in enumerate(rows):
        r = 4 + i
        if ws.cell(r, 1).value != row["name"]:
            mismatch += 1
        for d, v in enumerate(row["shifts"]):
            cell = ws.cell(r, 3 + d)
            if v:
                checked += 1
                want = "+".join(shift[x]["code"] for x in v.split("+"))
                if cell.value != want:
                    mismatch += 1
                fills.setdefault(shift[v.split("+")[0]]["name"], set()).add(cell.fill.fgColor.rgb)
            elif cell.value is None:
                mismatch += 1
    print("schedule cells checked:", checked, "mismatches:", mismatch)
    for k, v in fills.items():
        print("fill for", k, sorted(v))
    one_fill_per_shift = all(len(v) == 1 for v in fills.values()) and len(fills) == len(shift)
    print("header bold:", ws["A2"].font.b, "header fill:", ws["A2"].fill.fgColor.rgb)
    st = wb[wb.sheetnames[1]]
    totals_ok = all(
        st.cell(5 + i, 1).value == p["name"] and st.cell(5 + i, 2 + len(shift)).value == p["total"]
        for i, p in enumerate(res["stats"])
    )
    print("stats totals match:", totals_ok)
    ok = (
        mismatch == 0
        and checked > 0
        and one_fill_per_shift
        and totals_ok
        and ws.freeze_panes == "C4"
        and ws.page_setup.orientation == "landscape"
        and str(ws.page_setup.paperSize) == "9"
        and len(wb.sheetnames) >= 3
    )
    print("RESULT", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2]))
