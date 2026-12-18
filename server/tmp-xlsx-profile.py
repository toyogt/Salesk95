import openpyxl
from collections import Counter
from datetime import datetime, date

path = r"c:\Users\USER\Downloads\Retail Sales Mater 2026.xlsx"
wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
print("SHEETS", wb.sheetnames)
for name in wb.sheetnames:
    ws = wb[name]
    rows = ws.iter_rows(values_only=True)
    try:
        header = next(rows)
    except StopIteration:
        print(f"\n=== {name} EMPTY ===")
        continue
    headers = [str(h).strip() if h is not None else f"col_{i}" for i, h in enumerate(header)]
    print(f"\n=== SHEET {name!r} cols={len(headers)} ===")
    print("HEADERS:", " | ".join(headers))
    samples = []
    counts = [0] * len(headers)
    nulls = [0] * len(headers)
    types = [Counter() for _ in headers]
    uniques = [set() for _ in headers]
    numeric_min = [None] * len(headers)
    numeric_max = [None] * len(headers)
    n = 0
    for row in rows:
        if row is None or all(c is None or str(c).strip() == "" for c in row):
            continue
        n += 1
        if len(samples) < 3:
            samples.append(row)
        for i, value in enumerate(row[:len(headers)]):
            if value is None or (isinstance(value, str) and value.strip() == ""):
                nulls[i] += 1
                continue
            counts[i] += 1
            if isinstance(value, bool):
                kind = "bool"
            elif isinstance(value, datetime):
                kind = "datetime"
            elif isinstance(value, date):
                kind = "date"
            elif isinstance(value, int) and not isinstance(value, bool):
                kind = "int"
            elif isinstance(value, float):
                kind = "float"
            else:
                kind = "text"
            types[i][kind] += 1
            if kind in ("int", "float"):
                numeric_min[i] = value if numeric_min[i] is None else min(numeric_min[i], value)
                numeric_max[i] = value if numeric_max[i] is None else max(numeric_max[i], value)
            if len(uniques[i]) < 25:
                shown = value.isoformat() if isinstance(value, (datetime, date)) else value
                uniques[i].add(str(shown)[:80])
    print("ROWS", n)
    for i, h in enumerate(headers):
        type_s = ", ".join(f"{k}:{v}" for k, v in types[i].most_common())
        extra = ""
        if numeric_min[i] is not None:
            extra = f" min={numeric_min[i]} max={numeric_max[i]}"
        uniq = ""
        if len(uniques[i]) <= 20 and counts[i]:
            uniq = " values=" + " ; ".join(sorted(uniques[i])[:20])
        print(f"  [{i}] {h} | filled={counts[i]} null={nulls[i]} | {type_s}{extra}{uniq}")
    print("SAMPLE:")
    for sample in samples:
        print("  ", sample[:min(12, len(sample))])
wb.close()
