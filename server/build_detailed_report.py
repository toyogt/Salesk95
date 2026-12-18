import json
from collections import defaultdict
from datetime import datetime, date, timedelta
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

SOURCE = r"c:\Users\USER\Downloads\Retail Sales Mater 2026.xlsx"
OUT = r"c:\Users\USER\Downloads\K95 Retail Detailed Report.xlsx"
JSON_OUT = r"c:\Users\USER\Downloads\Development\Salesk95-develop\server\tmp-report.json"

NAMES = {
    "BALAJI-DELHI": "BALAJI Enterprise South Delhi",
    "BARA-CHENNAI": "Bara Bazaar Chennai",
    "DEEPAK-NOIDA": "DEEPAK Traders Noida",
    "FOOD PARADISE-DELHI": "Food Paradise",
    "GLS-BANGLORE": "GLS Bangalore",
    "KUNARK-DELHI": "Kunark Marketing",
    "MANJU-GURAGON": "Manju Enterprises Gurgaon",
    "PATREEK-FARIDABAD": "Patreek Enterprises Faridabad",
    "PEARL-DELHI": "Pearl Foods",
    "RAHUL-DELHI": "Rahul Associates",
    "SIMRAN-GURAGON": "Simran Gurgaon",
    "SSE-GURAGON": "SSE Global Gurgaon",
    "TALWAR-DELHI": "Talwar Enterprises West Delhi",
    "WOLDKO-MUMBAI": "Woldko Trading Mumbai",
    "YOGI-MUMBAI": "Yogi Sales",
}
MONTHS = ["2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10"]
LABELS = ["May", "Jun", "Jul", "Aug", "Sep", "Oct"]
NAVY = "1E3C72"
FILL = PatternFill("solid", fgColor=NAVY)
WHITE = Font(color="FFFFFF", bold=True, name="Calibri", size=10)
TITLE = Font(bold=True, name="Calibri", size=16, color=NAVY)
NOTE = Font(name="Calibri", size=10, color="526174")
BODY = Font(name="Calibri", size=10)
THIN = Border(
    left=Side(style="thin", color="E2E8F0"),
    right=Side(style="thin", color="E2E8F0"),
    top=Side(style="thin", color="E2E8F0"),
    bottom=Side(style="thin", color="E2E8F0"),
)
ALT = PatternFill("solid", fgColor="F4F7FC")


def parse_dt(value):
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        return value
    if isinstance(value, date):
        return datetime(value.year, value.month, value.day)
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return datetime(1899, 12, 30) + timedelta(days=float(value))
    text = str(value).strip().replace("+00", "").replace("Z", "")
    for fmt in ("%Y-%m-%d %H:%M:%S.%f", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d"):
        try:
            chunk = text[:26] if fmt.endswith("%f") else text[:19]
            return datetime.strptime(chunk, fmt)
        except ValueError:
            continue
    return None


def month_key(value):
    parsed = parse_dt(value)
    return f"{parsed.year:04d}-{parsed.month:02d}" if parsed else ""


def group_of(dist):
    if dist in ("WOLDKO-MUMBAI", "YOGI-MUMBAI"):
        return "Woldko and Yogi"
    if dist == "BARA-CHENNAI":
        return "Bara Bazar Chennai"
    return "Other distributors"


def city_of(dist):
    text = dist or ""
    for token, city in (("MUMBAI", "Mumbai"), ("CHENNAI", "Chennai"), ("NOIDA", "Noida"), ("FARIDABAD", "Faridabad"), ("BANGLORE", "Bangalore"), ("GURAGON", "Gurgaon"), ("DELHI", "Delhi")):
        if token in text:
            return city
    return "Other"


def load(wb, name):
    import openpyxl
    ws = wb[name]
    rows = ws.iter_rows(values_only=True)
    header = [str(cell) if cell is not None else "" for cell in next(rows)]
    index = {col: i for i, col in enumerate(header)}
    data = [row for row in rows if row and any(cell is not None and str(cell).strip() != "" for cell in row)]
    return index, data


def style_header(ws, row, cols):
    for col in range(1, cols + 1):
        cell = ws.cell(row, col)
        cell.fill = FILL
        cell.font = WHITE
        cell.alignment = Alignment(wrap_text=True, vertical="center")
        cell.border = THIN
    ws.row_dimensions[row].height = 30
    ws.auto_filter.ref = f"A{row}:{get_column_letter(cols)}{ws.max_row}"
    ws.freeze_panes = f"A{row + 1}"
    ws.auto_filter.ref = f"A{row}:{get_column_letter(cols)}{max(ws.max_row, row)}"


def paint(ws, start, money_cols, pct_cols):
    for r in range(start, ws.max_row + 1):
        for c in range(1, ws.max_column + 1):
            cell = ws.cell(r, c)
            cell.font = BODY
            cell.border = THIN
            cell.alignment = Alignment(vertical="center")
            if r % 2 == 0:
                cell.fill = ALT
            if c in money_cols and isinstance(cell.value, (int, float)):
                cell.number_format = '#,##0'
            if c in pct_cols and isinstance(cell.value, (int, float)):
                cell.number_format = '0.0%'
    for col in range(1, ws.max_column + 1):
        ws.column_dimensions[get_column_letter(col)].width = 16
    ws.column_dimensions["A"].width = 34
    ws.column_dimensions["B"].width = 22


def growth(current, previous):
    if previous in (None, 0):
        return None if not current else None
    return (current - previous) / previous


def main():
    import openpyxl
    wb = openpyxl.load_workbook(SOURCE, read_only=True, data_only=True)
    oi, outlets = load(wb, "Outlets")
    vi, visits = load(wb, "Visits")
    ri, orders = load(wb, "Orders")
    wb.close()

    created = defaultdict(list)
    outlet_ids = defaultdict(set)
    for row in outlets:
        dist = row[oi["distributor_id"]]
        created[dist].append(month_key(row[oi["created_at"]]))
        if row[oi["outlet_id"]]:
            outlet_ids[dist].add(row[oi["outlet_id"]])

    sales = defaultdict(float)
    order_n = defaultdict(int)
    buyers = defaultdict(set)
    order_months = defaultdict(set)
    last_order = {}
    order_times = defaultdict(int)
    person_sales = defaultdict(float)
    person_orders = defaultdict(int)
    person_buyers = defaultdict(set)
    person_visits = defaultdict(int)
    product_sales = defaultdict(float)
    product_outlets = defaultdict(lambda: defaultdict(set))
    dist_product = defaultdict(float)

    for row in orders:
        if row[ri["order_status"]] == "Cancelled":
            continue
        dist = row[ri["distributor_id"]]
        key = month_key(row[ri["created_at"]])
        person = str(row[ri["created_by_email"]] or "").lower()
        outlet = row[ri["outlet_id"]]
        when = parse_dt(row[ri["created_at"]])
        if key in MONTHS:
            order_n[(dist, key)] += 1
            if outlet:
                buyers[(dist, key)].add(outlet)
            if person:
                person_orders[person] += 1
                if outlet:
                    person_buyers[person].add(outlet)
        if outlet and when:
            order_months[outlet].add(key)
            order_times[outlet] += 1
            if outlet not in last_order or when > last_order[outlet]:
                last_order[outlet] = when
        try:
            items = json.loads(row[ri["items"]] or "[]")
        except json.JSONDecodeError:
            items = []
        for item in items:
            qty = float(item.get("qty") or 0)
            rate = float(item.get("rate") or 0)
            amount = qty * rate
            product = (item.get("product_name") or item.get("product_id") or "Unknown").strip()
            if key in MONTHS:
                sales[(dist, key)] += amount
                product_sales[(product, key)] += amount
                dist_product[(dist, product, key)] += amount
                if person:
                    person_sales[person] += amount
            if outlet and key in MONTHS:
                product_outlets[product][outlet].add(key)

    visit_n = defaultdict(int)
    visited = defaultdict(set)
    for row in visits:
        dist = row[vi["distributor_id"]]
        key = month_key(row[vi["visit_date"]])
        person = str(row[vi["created_by_email"]] or "").lower()
        if key not in MONTHS:
            continue
        visit_n[(dist, key)] += 1
        if person:
            person_visits[person] += 1
        if row[vi["outlet_id"]]:
            visited[(dist, key)].add(row[vi["outlet_id"]])

    distributors = sorted(set(created) | {d for d, _m in sales} | {d for d, _m in visit_n}, key=lambda d: (group_of(d), NAMES.get(d, d)))

    def pack(dist):
        row = {
            "group": group_of(dist),
            "name": NAMES.get(dist, dist),
            "id": dist,
            "city": city_of(dist),
            "sales": [],
            "orders": [],
            "buyers": [],
            "active": [],
            "new": [],
            "non": [],
            "visits": [],
            "visited": [],
            "growth": [],
        }
        previous = None
        for key in MONTHS:
            active = sum(1 for item in created.get(dist, []) if item and item <= key)
            new_n = sum(1 for item in created.get(dist, []) if item == key)
            amount = round(sales[(dist, key)], 2)
            row["sales"].append(amount)
            row["orders"].append(order_n[(dist, key)])
            row["buyers"].append(len(buyers[(dist, key)]))
            row["active"].append(active)
            row["new"].append(new_n)
            row["non"].append(max(0, active - len(buyers[(dist, key)])))
            row["visits"].append(visit_n[(dist, key)])
            row["visited"].append(len(visited[(dist, key)]))
            row["growth"].append(growth(amount, previous))
            previous = amount
        owned = outlet_ids.get(dist, set())
        row["dead"] = sum(1 for outlet in owned if order_times[outlet] == 0)
        slow_cut = datetime(2026, 8, 15)
        row["slow"] = 0
        for outlet in owned:
            times = order_times[outlet]
            if times <= 0:
                continue
            last = last_order.get(outlet)
            if times == 1 or (last and last <= slow_cut):
                row["slow"] += 1
        return row

    rows = [pack(dist) for dist in distributors]
    rows.sort(key=lambda item: (-sum(item["sales"]), item["name"]))

    products = []
    names = sorted({product for product, _month in product_sales})
    for product in names:
        series = [round(product_sales[(product, key)], 2) for key in MONTHS]
        if not any(series):
            continue
        outlets_buying = product_outlets[product]
        repeat = sum(1 for months in outlets_buying.values() if len(months) >= 2)
        products.append({
            "name": product,
            "sales": series,
            "outlets": len(outlets_buying),
            "repeat": repeat,
        })
    products.sort(key=lambda item: -sum(item["sales"]))

    people = []
    for person in sorted(set(person_sales) | set(person_visits)):
        people.append({
            "name": person or "Not recorded",
            "sales": round(person_sales[person], 2),
            "orders": person_orders[person],
            "visits": person_visits[person],
            "buyers": len(person_buyers[person]),
        })
    people.sort(key=lambda item: -item["sales"])

    book = Workbook()
    intro = book.active
    intro.title = "Read me"
    intro["A1"] = "K95 Retail detailed report"
    intro["A1"].font = TITLE
    intro["A2"] = "1 May 2026 to 14 Oct 2026. October stops on 14 Oct because that is the last order in the Excel file. Cancelled orders are excluded. Sales = quantity x rate."
    intro["A2"].font = NOTE
    intro.merge_cells("A2:F2")
    lines = [
        "Scorecard: six-month totals, May-to-October growth, dead outlets, and slow outlets.",
        "Monthly sales and Monthly growth: one row per distributor.",
        "Outlet base: active outlets, new outlets, buyers, and non-buyers for each month.",
        "Visits: visit counts, visited outlets, and orders divided by visits.",
        "Products: sales by month, outlets that bought the product, and outlets that bought it in two or more months.",
        "Salespeople: sales, orders, visits, and buyers.",
        "The last three sheets repeat the distributor view for Woldko and Yogi, Bara Bazar Chennai, and everyone else.",
        "Dead outlet: no order from May to October. Slow outlet: only one order, or the last order was on or before 15 Aug 2026.",
        "A blank growth cell means the previous month was zero, so a percentage is not meaningful.",
    ]
    for i, line in enumerate(lines, 4):
        intro.cell(i, 1, line).font = BODY
    intro.column_dimensions["A"].width = 140

    def add_table(title, headers, data, money, pct):
        ws = book.create_sheet(title)
        ws["A1"] = title
        ws["A1"].font = TITLE
        header_row = 3
        for c, header in enumerate(headers, 1):
            ws.cell(header_row, c, header)
        for r, values in enumerate(data, header_row + 1):
            for c, value in enumerate(values, 1):
                ws.cell(r, c, value)
        style_header(ws, header_row, len(headers))
        paint(ws, header_row + 1, set(money), set(pct))
        ws.auto_filter.ref = f"A{header_row}:{get_column_letter(len(headers))}{ws.max_row}"
        return ws

    score_headers = ["Distributor", "Group", "City", "Sales", "Orders", "Buyers", "Active outlets", "New outlets", "Non-buyers", "Visits", "Visited outlets", "Conversion", "Bill size", "May sales", "Oct sales", "May to Oct", "Dead", "Slow"]
    score = []
    for item in rows:
        total_sales = sum(item["sales"])
        total_orders = sum(item["orders"])
        total_visits = sum(item["visits"])
        score.append([
            item["name"], item["group"], item["city"], total_sales, total_orders, item["buyers"][-1],
            item["active"][-1], sum(item["new"]), item["non"][-1], total_visits, item["visited"][-1],
            (total_orders / total_visits) if total_visits else None,
            (total_sales / total_orders) if total_orders else None,
            item["sales"][0], item["sales"][-1], growth(item["sales"][-1], item["sales"][0]),
            item["dead"], item["slow"],
        ])
    add_table("Scorecard", score_headers, score, [4, 13, 14, 15], [12, 16])

    sales_headers = ["Distributor", "Group"] + LABELS + ["Total"]
    add_table("Monthly sales", sales_headers, [[item["name"], item["group"], *item["sales"], sum(item["sales"])] for item in rows], list(range(3, 10)), [])
    growth_headers = ["Distributor", "Group", "Jun vs May", "Jul vs Jun", "Aug vs Jul", "Sep vs Aug", "Oct vs Sep", "May to Oct"]
    add_table("Monthly growth", growth_headers, [[item["name"], item["group"], *item["growth"][1:], growth(item["sales"][-1], item["sales"][0])] for item in rows], [], list(range(3, 9)))

    base_headers = ["Distributor", "Group"]
    for label in LABELS:
        base_headers += [f"{label} outlets", f"{label} new", f"{label} buyers", f"{label} non-buyers"]
    base_rows = []
    for item in rows:
        values = [item["name"], item["group"]]
        for i in range(6):
            values += [item["active"][i], item["new"][i], item["buyers"][i], item["non"][i]]
        base_rows.append(values)
    add_table("Outlet base", base_headers, base_rows, [], [])

    visit_headers = ["Distributor", "Group"]
    for label in LABELS:
        visit_headers += [f"{label} visits", f"{label} visited", f"{label} conversion"]
    visit_rows = []
    for item in rows:
        values = [item["name"], item["group"]]
        for i in range(6):
            values += [item["visits"][i], item["visited"][i], (item["orders"][i] / item["visits"][i]) if item["visits"][i] else None]
        visit_rows.append(values)
    add_table("Visits", visit_headers, visit_rows, [], [5, 8, 11, 14, 17, 20])

    prod_headers = ["Product"] + LABELS + ["Total", "Outlets", "Bought again"]
    add_table("Products", prod_headers, [[item["name"], *item["sales"], sum(item["sales"]), item["outlets"], item["repeat"]] for item in products], list(range(2, 9)), [])

    people_headers = ["Salesperson", "Sales", "Orders", "Visits", "Buyers", "Conversion", "Bill size"]
    people_rows = [[item["name"], item["sales"], item["orders"], item["visits"], item["buyers"], (item["orders"] / item["visits"]) if item["visits"] else None, (item["sales"] / item["orders"]) if item["orders"] else None] for item in people]
    add_table("Salespeople", people_headers, people_rows, [2, 7], [6])

    for title, group in (("Woldko and Yogi", "Woldko and Yogi"), ("Bara Bazar Chennai", "Bara Bazar Chennai"), ("Other distributors", "Other distributors")):
        chosen = [item for item in rows if item["group"] == group]
        block = []
        for item in chosen:
            block.append([item["name"], "Sales", *item["sales"], sum(item["sales"])])
            block.append([item["name"], "Growth vs prior", None, *item["growth"][1:], growth(item["sales"][-1], item["sales"][0])])
            block.append([item["name"], "Active outlets", *item["active"], item["active"][-1]])
            block.append([item["name"], "New outlets", *item["new"], sum(item["new"])])
            block.append([item["name"], "Buyers", *item["buyers"], item["buyers"][-1]])
            block.append([item["name"], "Non-buyers", *item["non"], item["non"][-1]])
            block.append([item["name"], "Visits", *item["visits"], sum(item["visits"])])
        add_table(title[:31], ["Distributor", "Measure"] + LABELS + ["Total"], block, list(range(3, 10)), [])

    book.save(OUT)
    print(OUT)


if __name__ == "__main__":
    main()
