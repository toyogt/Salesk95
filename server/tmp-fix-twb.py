import pathlib
import re

path = pathlib.Path(r"c:\Users\USER\Downloads\K95 Retail Dashboard.twb")
text = path.read_text(encoding="utf-8")
text = re.sub(r"<dashboards>.*?</dashboards>", "<dashboards></dashboards>", text, count=1, flags=re.S)
text = re.sub(
    r"<window class='dashboard' maximized='true' name='K95 Retail'>.*?</window>",
    "",
    text,
    count=1,
    flags=re.S,
)
text = text.replace(
    "<window class='worksheet' name='Sales by Month'>",
    "<window class='worksheet' maximized='true' name='Sales by Month'>",
    1,
)
path.write_text(text, encoding="utf-8", newline="\n")
print("ok", "class='dashboard'" not in text)
