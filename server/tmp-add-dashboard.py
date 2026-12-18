import zipfile
from pathlib import Path

src = Path(r"c:\Users\USER\Downloads\K95 Retail Dashboard.twbx")
text = zipfile.ZipFile(src).read("K95 Retail Dashboard.twb").decode("utf-8")

sheets = [
    "Sales by Month",
    "Growth by Month",
    "Outlets Buyers Non-buyers",
    "Buyers by Month",
    "Non-buyers by Month",
    "Product Sales",
]
heights = [16333, 16333, 16333, 16333, 16334, 16334]
zones = []
y = 1000
for index, (name, height) in enumerate(zip(sheets, heights), start=20):
    zones.append(f"""<zone h='{height}' id='{index}' is-fixed='true' name='{name}' w='96800' x='1600' y='{y}'>
              <layout-cache type-h='cell' type-w='cell' />
              <zone-style>
                <format attr='border-color' value='#000000' />
                <format attr='border-style' value='none' />
                <format attr='border-width' value='0' />
                <format attr='margin' value='4' />
              </zone-style>
            </zone>""")
    y += height

dashboard = f"""<dashboards>
    <dashboard name='K95 Retail'>
      <style />
      <size sizing-mode='automatic' />
      <datasources>
        <datasource caption='Distributor Month' name='federated.distributor_month' />
        <datasource caption='Product Month' name='federated.product_month' />
      </datasources>
      <zones>
        <zone h='100000' id='2' type='layout-basic' w='100000' x='0' y='0'>
          <zone h='98000' id='8' param='vert' type='layout-flow' w='98400' x='800' y='1000'>
            {''.join(zones)}
          </zone>
        </zone>
      </zones>
    </dashboard>
  </dashboards>
  """

if "<windows" not in text:
    raise SystemExit("windows tag missing")
text = text.replace("<windows", dashboard + "<windows", 1)
text = text.replace(
    "<window class='worksheet' maximized='true' name='Sales by Month'>",
    "<window class='worksheet' name='Sales by Month'>",
    1,
)
window = """<window class='dashboard' maximized='true' name='K95 Retail'>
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
    </window>
    """
text = text.replace("<windows source-height='30'>", "<windows source-height='30'>\n    " + window, 1)

out = Path(r"c:\Users\USER\Downloads\K95 Retail Dashboard.twbx")
tmp = Path(r"c:\Users\USER\Downloads\K95 Retail Dashboard.new.twbx")
with zipfile.ZipFile(src, "r") as old, zipfile.ZipFile(tmp, "w") as new:
    for item in old.infolist():
        data = text.encode("utf-8") if item.filename.endswith(".twb") else old.read(item.filename)
        new.writestr(item.filename, data, compress_type=item.compress_type)
tmp.replace(out)
print("wrote", out, "dashboard", "name='K95 Retail'" in text)
