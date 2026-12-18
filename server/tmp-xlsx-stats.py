import json
import openpyxl
from datetime import datetime, date, timedelta
from collections import Counter

path = r"c:\Users\USER\Downloads\Retail Sales Mater 2026.xlsx"
wb = openpyxl.load_workbook(path, read_only=True, data_only=True)

def parse_text_dt(value):
    if value is None:
        return None
    text = str(value).strip()
    if not text:
        return None
    text = text.replace("+00", "")
    for fmt in ("%Y-%m-%d %H:%M:%S.%f", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d"):
        try:
            return datetime.strptime(text[:26] if "." in text and fmt.endswith("f") else text[:19], fmt)
        except ValueError:
            continue
    return None

orders = wb["Orders"]
rows = orders.iter_rows(values_only=True)
header = [str(h) for h in next(rows)]
idx = {name: i for i, name in enumerate(header)}
status = Counter()
months = Counter()
lines = 0
qty = 0
value = 0.0
products = Counter()
bad_json = 0
min_d = max_d = None
for row in rows:
    status[row[idx["order_status"]]] += 1
    created = parse_text_dt(row[idx["created_at"]])
    if created:
        months[created.strftime("%Y-%m")] += 1
        min_d = created if min_d is None else min(min_d, created)
        max_d = created if max_d is None else max(max_d, created)
    raw = row[idx["items"]]
    try:
        items = json.loads(raw) if raw else []
    except Exception:
        bad_json += 1
        items = []
    if row[idx["order_status"]] == "Cancelled":
        continue
    for item in items:
        lines += 1
        q = float(item.get("qty") or 0)
        r = float(item.get("rate") or 0)
        qty += q
        value += q * r
        products[item.get("product_name") or item.get("product_id")] += 1

print("ORDER STATUS", dict(status))
print("ORDER SPAN", min_d, max_d)
print("ORDERS BY MONTH", dict(sorted(months.items())))
print("NON-CANCEL LINES", lines, "QTY", qty, "VALUE", round(value, 2), "BAD JSON", bad_json)
print("PRODUCTS", len(products))
print("TOP PRODUCTS")
for name, count in products.most_common(12):
    print(" ", count, name)

visits = wb["Visits"]
vrows = visits.iter_rows(values_only=True)
vhead = [str(h) for h in next(vrows)]
vi = {name: i for i, name in enumerate(vhead)}
excel_epoch = datetime(1899, 12, 30)
vmin = vmax = None
vmonth = Counter()
no_outlet = 0
order_flag = 0
for row in vrows:
    if not row[vi["outlet_id"]]:
        no_outlet += 1
    if row[vi["order_created"]] is True:
        order_flag += 1
    value = row[vi["visit_date"]]
    if isinstance(value, (int, float)):
        day = excel_epoch + timedelta(days=float(value))
    elif isinstance(value, datetime):
        day = value
    else:
        continue
    vmin = day if vmin is None else min(vmin, day)
    vmax = day if vmax is None else max(vmax, day)
    vmonth[day.strftime("%Y-%m")] += 1
print("VISIT SPAN", vmin, vmax)
print("VISITS BY MONTH", dict(sorted(vmonth.items())))
print("VISITS NO OUTLET", no_outlet, "ORDER FLAG TRUE", order_flag)

outlets = wb["Outlets"]
orows = outlets.iter_rows(values_only=True)
ohead = [str(h) for h in next(orows)]
oi = {name: i for i, name in enumerate(ohead)}
odist = Counter()
created_m = Counter()
for row in orows:
    odist[row[oi["distributor_id"]]] += 1
    created = parse_text_dt(row[oi["created_at"]])
    if created:
        created_m[created.strftime("%Y-%m")] += 1
print("OUTLETS BY DIST", dict(odist))
print("OUTLETS CREATED", dict(sorted(created_m.items())))
wb.close()
