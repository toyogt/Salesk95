"""Build a Tableau Public workbook and a cleaned Excel source for the retail dashboard."""
import json
from collections import defaultdict
from datetime import datetime, date, timedelta
from xml.sax.saxutils import escape
import openpyxl

SOURCE = r"c:\Users\USER\Downloads\Retail Sales Mater 2026.xlsx"
EXCEL_OUT = r"c:\Users\USER\Downloads\K95 Retail Dashboard.xlsx"
TWB_OUT = r"c:\Users\USER\Downloads\K95 Retail Dashboard.twb"
EXCEL_PATH_FOR_TABLEAU = "C:/Users/USER/Downloads/K95 Retail Dashboard.xlsx"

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
MONTH_LABEL = {
    "2026-05": "May 2026",
    "2026-06": "Jun 2026",
    "2026-07": "Jul 2026",
    "2026-08": "Aug 2026",
    "2026-09": "Sep 2026",
    "2026-10": "Oct 2026",
}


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
    if not parsed:
        return ""
    return f"{parsed.year:04d}-{parsed.month:02d}"


def group_of(dist_id):
    if dist_id in ("WOLDKO-MUMBAI", "YOGI-MUMBAI"):
        return "Woldko and Yogi"
    if dist_id == "BARA-CHENNAI":
        return "Bara Bazar Chennai"
    return "Other distributors"


def city_of(dist_id):
    text = dist_id or ""
    if "MUMBAI" in text:
        return "Mumbai"
    if "CHENNAI" in text:
        return "Chennai"
    if "NOIDA" in text:
        return "Noida"
    if "FARIDABAD" in text:
        return "Faridabad"
    if "BANGLORE" in text:
        return "Bangalore"
    if "GURAGON" in text:
        return "Gurgaon"
    if "DELHI" in text:
        return "Delhi"
    return "Other"


def load_sheet(wb, name):
    ws = wb[name]
    rows = ws.iter_rows(values_only=True)
    header = [str(cell) if cell is not None else "" for cell in next(rows)]
    index = {col: i for i, col in enumerate(header)}
    data = []
    for row in rows:
        if row is None or all(cell is None or str(cell).strip() == "" for cell in row):
            continue
        data.append(row)
    return index, data


def main():
    wb = openpyxl.load_workbook(SOURCE, read_only=True, data_only=True)
    oi, outlets = load_sheet(wb, "Outlets")
    vi, visits = load_sheet(wb, "Visits")
    ri, orders = load_sheet(wb, "Orders")
    wb.close()

    created = defaultdict(list)
    for row in outlets:
        dist = row[oi["distributor_id"]]
        created[dist].append(month_key(row[oi["created_at"]]))

    sales = defaultdict(float)
    order_count = defaultdict(int)
    buyers = defaultdict(set)
    product_sales = defaultdict(float)
    product_qty = defaultdict(float)
    for row in orders:
        if row[ri["order_status"]] == "Cancelled":
            continue
        dist = row[ri["distributor_id"]]
        key = month_key(row[ri["created_at"]])
        if key not in MONTHS:
            continue
        order_count[(dist, key)] += 1
        outlet = row[ri["outlet_id"]]
        if outlet:
            buyers[(dist, key)].add(outlet)
        try:
            items = json.loads(row[ri["items"]] or "[]")
        except json.JSONDecodeError:
            items = []
        for item in items:
            qty = float(item.get("qty") or 0)
            rate = float(item.get("rate") or 0)
            amount = qty * rate
            sales[(dist, key)] += amount
            product = (item.get("product_name") or item.get("product_id") or "Unknown").strip()
            product_sales[(dist, key, product)] += amount
            product_qty[(dist, key, product)] += qty

    visit_count = defaultdict(int)
    visited = defaultdict(set)
    for row in visits:
        dist = row[vi["distributor_id"]]
        key = month_key(row[vi["visit_date"]])
        if key not in MONTHS:
            continue
        visit_count[(dist, key)] += 1
        outlet = row[vi["outlet_id"]]
        if outlet:
            visited[(dist, key)].add(outlet)

    distributors = sorted(set(created) | {dist for dist, _month in sales} | {dist for dist, _month in visit_count})
    dist_rows = []
    for dist in distributors:
        previous = None
        for key in MONTHS:
            active = sum(1 for item in created.get(dist, []) if item and item <= key)
            new_outlets = sum(1 for item in created.get(dist, []) if item == key)
            amount = round(sales[(dist, key)], 2)
            growth = None
            if previous not in (None, 0):
                growth = round((amount - previous) / previous, 4)
            elif previous == 0 and amount > 0:
                growth = None
            dist_rows.append({
                "report_group": group_of(dist),
                "distributor_id": dist,
                "distributor_name": NAMES.get(dist, dist),
                "city": city_of(dist),
                "month_key": key,
                "month_name": MONTH_LABEL[key],
                "sales": amount,
                "orders": order_count[(dist, key)],
                "buyers": len(buyers[(dist, key)]),
                "active_outlets": active,
                "new_outlets": new_outlets,
                "non_buyers": max(0, active - len(buyers[(dist, key)])),
                "visits": visit_count[(dist, key)],
                "visited_outlets": len(visited[(dist, key)]),
                "growth": growth,
            })
            previous = amount

    product_rows = []
    for (dist, key, product), amount in product_sales.items():
        product_rows.append({
            "report_group": group_of(dist),
            "distributor_id": dist,
            "distributor_name": NAMES.get(dist, dist),
            "city": city_of(dist),
            "month_key": key,
            "month_name": MONTH_LABEL[key],
            "product_name": product,
            "sales": round(amount, 2),
            "qty": product_qty[(dist, key, product)],
        })
    product_rows.sort(key=lambda item: (item["report_group"], item["distributor_name"], item["product_name"], item["month_key"]))

    out = openpyxl.Workbook()
    dist_sheet = out.active
    dist_sheet.title = "DistributorMonth"
    dist_headers = list(dist_rows[0].keys())
    dist_sheet.append(dist_headers)
    for item in dist_rows:
        dist_sheet.append([item[name] for name in dist_headers])
    prod_sheet = out.create_sheet("ProductMonth")
    prod_headers = list(product_rows[0].keys())
    prod_sheet.append(prod_headers)
    for item in product_rows:
        prod_sheet.append([item[name] for name in prod_headers])
    out.save(EXCEL_OUT)

    twb = render_twb(dist_headers, prod_headers)
    with open(TWB_OUT, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(twb)
    print(f"distributors {len(distributors)} dist rows {len(dist_rows)} product rows {len(product_rows)}")
    print(EXCEL_OUT)
    print(TWB_OUT)


def col_xml(name, datatype, ordinal):
    return f"<column datatype='{datatype}' name='{escape(name)}' ordinal='{ordinal}' />"


def metadata_xml(name, datatype, remote_type, parent):
    collation = ""
    if datatype == "string":
        collation = "<contains-null>true</contains-null><collation flag='1' name='LEN_RGB_S2' />"
    else:
        collation = "<contains-null>true</contains-null>"
    agg = "Count" if datatype == "string" else "Sum"
    return f"""<metadata-record class='column'>
            <remote-name>{escape(name)}</remote-name>
            <remote-type>{remote_type}</remote-type>
            <local-name>[{escape(name)}]</local-name>
            <parent-name>[{escape(parent)}]</parent-name>
            <remote-alias>{escape(name)}</remote-alias>
            <local-type>{datatype}</local-type>
            <aggregation>{agg}</aggregation>
            {collation}
          </metadata-record>"""


def datasource_xml(ds_name, caption, sheet, columns):
    conn = f"excel-direct.{ds_name}"
    federated = f"federated.{ds_name}"
    relation_cols = "\n            ".join(
        col_xml(name, datatype, i) for i, (name, datatype, _remote) in enumerate(columns)
    )
    meta = "\n          ".join(
        metadata_xml(name, datatype, remote, sheet) for name, datatype, remote in columns
    )
    fields = "\n      ".join(
        f"<column datatype='{datatype}' name='[{escape(name)}]' role='{'dimension' if datatype == 'string' else 'measure'}' type='{'nominal' if datatype == 'string' else 'quantitative'}' />"
        for name, datatype, _remote in columns
    )
    calcs = ""
    if sheet == "DistributorMonth":
        calcs = """
      <column caption='Bill Size' datatype='real' name='[Calculation_BillSize]' role='measure' type='quantitative'>
        <calculation class='tableau' formula='SUM([sales]) / SUM([orders])' />
      </column>
      <column caption='Buyer Rate' datatype='real' name='[Calculation_BuyerRate]' role='measure' type='quantitative'>
        <calculation class='tableau' formula='SUM([buyers]) / SUM([active_outlets])' />
      </column>
      <column caption='Conversion' datatype='real' name='[Calculation_Conversion]' role='measure' type='quantitative'>
        <calculation class='tableau' formula='SUM([orders]) / SUM([visits])' />
      </column>"""
    return f"""<datasource caption='{escape(caption)}' inline='true' name='{federated}' version='18.1'>
      <connection class='federated'>
        <named-connections>
          <named-connection caption='K95 Retail Dashboard' name='{conn}'>
            <connection class='excel-direct' cleaning='no' compat='no' filename='{EXCEL_PATH_FOR_TABLEAU}' interpretationMode='0' />
          </named-connection>
        </named-connections>
        <relation connection='{conn}' name='{escape(sheet)}' table='[{escape(sheet)}$]' type='table'>
          <columns header='yes'>
            {relation_cols}
          </columns>
        </relation>
        <metadata-records>
          {meta}
        </metadata-records>
      </connection>
      {fields}{calcs}
      <layout dim-ordering='alphabetic' dim-percentage='0.5' measure-ordering='alphabetic' measure-percentage='0.5' show-structure='true' />
      <semantic-values>
        <semantic-value key='[Country].[Name]' value='&quot;India&quot;' />
      </semantic-values>
    </datasource>"""


def deps(ds, specs):
    parts = []
    for name, datatype, role, kind in specs:
        parts.append(
            f"<column datatype='{datatype}' name='[{escape(name)}]' role='{role}' type='{kind}' />"
        )
        if role == "dimension":
            pivot = "nominal" if kind == "nominal" else "ordinal"
            parts.append(
                f"<column-instance column='[{escape(name)}]' derivation='None' name='[none:{escape(name)}:nk]' pivot='key' type='{pivot}' />"
            )
        else:
            parts.append(
                f"<column-instance column='[{escape(name)}]' derivation='Sum' name='[sum:{escape(name)}:qk]' pivot='key' type='quantitative' />"
            )
    return "\n            ".join(parts)


def text_sheet(name, ds, row_field, col_field, measure):
    row = f"[federated.{ds}].[none:{row_field}:nk]"
    col = f"[federated.{ds}].[none:{col_field}:nk]"
    text = f"[federated.{ds}].[sum:{measure}:qk]"
    return f"""<worksheet name='{escape(name)}'>
      <table>
        <view>
          <datasources>
            <datasource caption='{escape(ds)}' name='federated.{ds}' />
          </datasources>
          <datasource-dependencies datasource='federated.{ds}'>
            <column datatype='string' name='[{escape(row_field)}]' role='dimension' type='nominal' />
            <column datatype='string' name='[{escape(col_field)}]' role='dimension' type='nominal' />
            <column datatype='real' name='[{escape(measure)}]' role='measure' type='quantitative' />
            <column-instance column='[{escape(row_field)}]' derivation='None' name='[none:{escape(row_field)}:nk]' pivot='key' type='nominal' />
            <column-instance column='[{escape(col_field)}]' derivation='None' name='[none:{escape(col_field)}:nk]' pivot='key' type='nominal' />
            <column-instance column='[{escape(measure)}]' derivation='Sum' name='[sum:{escape(measure)}:qk]' pivot='key' type='quantitative' />
          </datasource-dependencies>
          <aggregation value='true' />
        </view>
        <style />
        <panes>
          <pane>
            <view>
              <breakdown value='auto' />
            </view>
            <mark class='Automatic' />
            <encodings>
              <text column='{text}' />
            </encodings>
            <style>
              <style-rule element='mark'>
                <format attr='mark-labels-show' value='true' />
              </style-rule>
            </style>
          </pane>
        </panes>
        <rows>{row}</rows>
        <cols>{col}</cols>
      </table>
    </worksheet>"""


def window_xml(name, kind):
    maximized = " maximized='true'" if kind == "dashboard" else ""
    return f"""<window class='{kind}'{maximized} name='{escape(name)}'>
      <cards>
        <edge name='left'>
          <strip size='160'>
            <card type='pages' />
            <card type='filters' />
            <card type='marks' />
          </strip>
        </edge>
        <edge name='top'>
          <strip size='31'>
            <card type='title' />
          </strip>
        </edge>
      </cards>
    </window>"""


def render_twb(dist_headers, prod_headers):
    dist_types = {
        "sales": ("real", 5),
        "orders": ("real", 5),
        "buyers": ("real", 5),
        "active_outlets": ("real", 5),
        "new_outlets": ("real", 5),
        "non_buyers": ("real", 5),
        "visits": ("real", 5),
        "visited_outlets": ("real", 5),
        "growth": ("real", 5),
    }
    prod_types = {"sales": ("real", 5), "qty": ("real", 5)}
    dist_columns = [(name, *dist_types.get(name, ("string", 130))) for name in dist_headers]
    prod_columns = [(name, *prod_types.get(name, ("string", 130))) for name in prod_headers]
    ds_dist = datasource_xml("distributor_month", "Distributor Month", "DistributorMonth", dist_columns)
    ds_prod = datasource_xml("product_month", "Product Month", "ProductMonth", prod_columns)
    sheets = "\n    ".join([
        text_sheet("Sales by Month", "distributor_month", "distributor_name", "month_key", "sales"),
        text_sheet("Growth by Month", "distributor_month", "distributor_name", "month_key", "growth"),
        text_sheet("Outlets Buyers Non-buyers", "distributor_month", "distributor_name", "month_key", "active_outlets"),
        text_sheet("Buyers by Month", "distributor_month", "distributor_name", "month_key", "buyers"),
        text_sheet("Non-buyers by Month", "distributor_month", "distributor_name", "month_key", "non_buyers"),
        text_sheet("Product Sales", "product_month", "product_name", "month_key", "sales"),
    ])
    windows = "\n    ".join([
        window_xml("K95 Retail", "dashboard"),
        window_xml("Sales by Month", "worksheet"),
        window_xml("Growth by Month", "worksheet"),
        window_xml("Outlets Buyers Non-buyers", "worksheet"),
        window_xml("Buyers by Month", "worksheet"),
        window_xml("Non-buyers by Month", "worksheet"),
        window_xml("Product Sales", "worksheet"),
    ])
    return f"""<?xml version='1.0' encoding='utf-8' ?>
<workbook original-version='18.1' source-build='2023.3.0 (20233.23.1017.0948)' source-platform='win' version='18.1' xmlns:user='http://www.tableausoftware.com/xml/user'>
  <preferences>
    <preference name='ui.encoding.shelf.height' value='24' />
    <preference name='ui.shelf.height' value='26' />
  </preferences>
  <datasources>
    {ds_dist}
    {ds_prod}
  </datasources>
  <worksheets>
    {sheets}
  </worksheets>
  <dashboards>
    <dashboard name='K95 Retail'>
      <style />
      <size maxheight='860' maxwidth='1400' minheight='700' minwidth='1100' />
      <datasources>
        <datasource caption='Distributor Month' name='federated.distributor_month' />
        <datasource caption='Product Month' name='federated.product_month' />
      </datasources>
      <datasource-dependencies datasource='federated.distributor_month'>
        <column datatype='string' name='[report_group]' role='dimension' type='nominal' />
        <column-instance column='[report_group]' derivation='None' name='[none:report_group:nk]' pivot='key' type='nominal' />
      </datasource-dependencies>
      <zones>
        <zone h='100000' id='2' type='layout-basic' w='100000' x='0' y='0'>
          <zone h='98000' id='3' param='vert' type='layout-flow' w='98000' x='1000' y='1000'>
            <zone h='8000' id='4' name='K95 Retail sales, May to Oct 2026. October in this file runs through 14 Oct. Cancelled orders are excluded.' type='text' w='98000' x='1000' y='1000'>
              <formatted-text>
                <run fontcolor='#1e3c72' fontsize='16' bold='true'>K95 Retail  |  May to October 2026</run>
                <run>&#10;Sales are quantity times rate. Cancelled orders are excluded. October stops on 14 Oct because that is the last order in the Excel file.</run>
              </formatted-text>
              <zone-style>
                <format attr='border-style' value='none' />
                <format attr='margin' value='4' />
              </zone-style>
            </zone>
            <zone h='7000' id='5' name='Sales by Month' param='[federated.distributor_month].[none:report_group:nk]' type='filter' values='database' w='98000' x='1000' y='9000'>
              <zone-style>
                <format attr='border-style' value='none' />
                <format attr='margin' value='4' />
              </zone-style>
            </zone>
            <zone h='27000' id='6' name='Sales by Month' w='98000' x='1000' y='16000'>
              <zone-style>
                <format attr='border-color' value='#d0d7e2' />
                <format attr='border-style' value='solid' />
                <format attr='border-width' value='1' />
                <format attr='margin' value='4' />
              </zone-style>
            </zone>
            <zone h='18000' id='7' name='Growth by Month' w='98000' x='1000' y='43000'>
              <zone-style>
                <format attr='border-color' value='#d0d7e2' />
                <format attr='border-style' value='solid' />
                <format attr='border-width' value='1' />
                <format attr='margin' value='4' />
              </zone-style>
            </zone>
            <zone h='18000' id='8' param='horz' type='layout-flow' w='98000' x='1000' y='61000'>
              <zone h='18000' id='9' name='Buyers by Month' w='49000' x='1000' y='61000'>
                <zone-style>
                  <format attr='border-color' value='#d0d7e2' />
                  <format attr='border-style' value='solid' />
                  <format attr='border-width' value='1' />
                  <format attr='margin' value='4' />
                </zone-style>
              </zone>
              <zone h='18000' id='10' name='Non-buyers by Month' w='49000' x='50000' y='61000'>
                <zone-style>
                  <format attr='border-color' value='#d0d7e2' />
                  <format attr='border-style' value='solid' />
                  <format attr='border-width' value='1' />
                  <format attr='margin' value='4' />
                </zone-style>
              </zone>
            </zone>
            <zone h='18000' id='11' name='Product Sales' w='98000' x='1000' y='79000'>
              <zone-style>
                <format attr='border-color' value='#d0d7e2' />
                <format attr='border-style' value='solid' />
                <format attr='border-width' value='1' />
                <format attr='margin' value='4' />
              </zone-style>
            </zone>
          </zone>
        </zone>
      </zones>
    </dashboard>
  </dashboards>
  <windows source-height='30'>
    {windows}
  </windows>
</workbook>
"""


if __name__ == "__main__":
    main()
