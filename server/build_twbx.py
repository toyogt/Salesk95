import zipfile
from pathlib import Path

import openpyxl
from tableauhyperapi import (
    Connection,
    CreateMode,
    HyperProcess,
    Inserter,
    NULLABLE,
    SqlType,
    TableDefinition,
    TableName,
    Telemetry,
)

EXCEL = Path(r"c:\Users\USER\Downloads\K95 Retail Dashboard.xlsx")
TWB = Path(r"c:\Users\USER\Downloads\K95 Retail Dashboard.twb")
OUT_DIR = Path(r"c:\Users\USER\Downloads\K95-extract")
TWBX = Path(r"c:\Users\USER\Downloads\K95 Retail Dashboard.twbx")

DIST_COLS = [
    ("report_group", SqlType.text()),
    ("distributor_id", SqlType.text()),
    ("distributor_name", SqlType.text()),
    ("city", SqlType.text()),
    ("month_key", SqlType.text()),
    ("month_name", SqlType.text()),
    ("sales", SqlType.double()),
    ("orders", SqlType.double()),
    ("buyers", SqlType.double()),
    ("active_outlets", SqlType.double()),
    ("new_outlets", SqlType.double()),
    ("non_buyers", SqlType.double()),
    ("visits", SqlType.double()),
    ("visited_outlets", SqlType.double()),
    ("growth", SqlType.double()),
]
PROD_COLS = [
    ("report_group", SqlType.text()),
    ("distributor_id", SqlType.text()),
    ("distributor_name", SqlType.text()),
    ("city", SqlType.text()),
    ("month_key", SqlType.text()),
    ("month_name", SqlType.text()),
    ("product_name", SqlType.text()),
    ("sales", SqlType.double()),
    ("qty", SqlType.double()),
]


def rows_from_sheet(sheet, width):
    values = list(sheet.iter_rows(values_only=True))
    body = []
    for row in values[1:]:
        if row is None or all(cell is None or str(cell).strip() == "" for cell in row):
            continue
        item = []
        for index in range(width):
            cell = row[index] if index < len(row) else None
            if cell is None or cell == "":
                item.append(None)
            elif index < width and isinstance(cell, str):
                item.append(cell)
            else:
                item.append(cell)
        body.append(item)
    return body


def write_hyper(path, table_name, columns, data):
    definition = TableDefinition(
        TableName("public", table_name),
        [TableDefinition.Column(name, kind, NULLABLE) for name, kind in columns],
    )
    with HyperProcess(telemetry=Telemetry.DO_NOT_SEND_USAGE_DATA_TO_TABLEAU) as hyper:
        with Connection(endpoint=hyper.endpoint, database=str(path), create_mode=CreateMode.CREATE_AND_REPLACE) as connection:
            connection.catalog.create_table(definition)
            with Inserter(connection, definition) as inserter:
                inserter.add_rows(data)
                inserter.execute()


def swap_connection(text, old_name, hyper_name, table_name, dbname):
    old_named = (
        f"<named-connection caption='K95 Retail Dashboard' name='excel-direct.{old_name}'>\n"
        f"            <connection class='excel-direct' cleaning='no' compat='no' filename='C:/Users/USER/Downloads/K95 Retail Dashboard.xlsx' interpretationMode='0' />\n"
        f"          </named-connection>"
    )
    new_named = (
        f"<named-connection caption='{table_name}' name='hyper.{hyper_name}'>\n"
        f"            <connection authentication='auth-none' class='hyper' dbname='{dbname}' default-settings='yes' sslmode='' />\n"
        f"          </named-connection>"
    )
    if old_named not in text:
        raise SystemExit(f"named connection not found for {old_name}")
    text = text.replace(old_named, new_named, 1)
    text = text.replace(
        f"connection='excel-direct.{old_name}'",
        f"connection='hyper.{hyper_name}'",
        1,
    )
    text = text.replace(
        f"table='[{table_name}$]'",
        f"table='[public].[{table_name}]'",
        1,
    )
    return text


def main():
    book = openpyxl.load_workbook(EXCEL, read_only=True, data_only=True)
    dist_rows = rows_from_sheet(book["DistributorMonth"], len(DIST_COLS))
    prod_rows = rows_from_sheet(book["ProductMonth"], len(PROD_COLS))
    book.close()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    dist_hyper = OUT_DIR / "distributor_month.hyper"
    prod_hyper = OUT_DIR / "product_month.hyper"
    write_hyper(dist_hyper, "DistributorMonth", DIST_COLS, dist_rows)
    write_hyper(prod_hyper, "ProductMonth", PROD_COLS, prod_rows)

    text = TWB.read_text(encoding="utf-8")
    text = swap_connection(text, "distributor_month", "distributor_month", "DistributorMonth", "Data/Extracts/distributor_month.hyper")
    text = swap_connection(text, "product_month", "product_month", "ProductMonth", "Data/Extracts/product_month.hyper")
    twb_name = "K95 Retail Dashboard.twb"
    if TWBX.exists():
        TWBX.unlink()
    with zipfile.ZipFile(TWBX, "w") as package:
        package.writestr(twb_name, text.encode("utf-8"), compress_type=zipfile.ZIP_STORED)
        package.write(dist_hyper, "Data/Extracts/distributor_month.hyper", compress_type=zipfile.ZIP_DEFLATED)
        package.write(prod_hyper, "Data/Extracts/product_month.hyper", compress_type=zipfile.ZIP_DEFLATED)
    print(f"dist {len(dist_rows)} prod {len(prod_rows)}")
    print(TWBX)


if __name__ == "__main__":
    main()
