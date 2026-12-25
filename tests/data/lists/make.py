"""Makes the list files of the tests. They are kept in git, so this only runs
when one of them has to change:

    cd tests/data/lists && python3 make.py

It needs `libreoffice`, which writes the Excel files from the flat ODS files
that are built here.
"""

import pathlib
import shutil
import subprocess
import tempfile
import zipfile
from xml.sax.saxutils import escape, quoteattr

HERE = pathlib.Path(__file__).parent


def save(name, content, encoding="utf-8"):
    (HERE / name).write_bytes(content.encode(encoding))


def lines(*rows, end="\r\n"):
    return "".join(row + end for row in rows)


# ---- CSV ----

# The sample list of the design: three products. 200... are a shop's own codes.
NAMES = ["name", "price", "barcode", "weight", "copies"]
PRODUCTS = [
    ["زعفران قائنات", "1250000", "2000000000015", "4.6 گرم", "1"],
    ["پسته اکبری", "780000", "2000000000022", "500 گرم", "1"],
    ["چای لاهیجان", "320000", "2000000000039", "450 گرم", "1"],
]
for name, separator in [("products.csv", ","), ("semicolon.csv", ";"), ("tab.tsv", "\t")]:
    save(name, lines(*[separator.join(row) for row in [NAMES, *PRODUCTS]]))
save("bom.csv", "\ufeff" + lines(*[",".join(row) for row in [NAMES, *PRODUCTS]]))
save("unix.txt", lines(*[";".join(row) for row in [NAMES, *PRODUCTS]], end="\n"))

# Quotes, separators and line ends inside cells. No line end after the last row.
save(
    "quotes.csv",
    'name,note,price\r\n'
    '"Saffron, best","say ""hello""",10\r\n'
    '"two\r\nlines","a;b\tc",20\r\n'
    '"",in the middle " is just a sign,30',
)
# A `;` file whose names hold a comma.
save("semicolon-comma-name.csv", lines('"price, net";name', "1,5;a"))
save("short-rows.csv", lines("a,b,c", "1", "1,2", "1,2,3", "1,2,3,4,5"))
save(
    "empty-rows.csv",
    lines("", "name,price", "", "a,1", ",", "   ", "b,2", ",,,", "", "c,3", "", ""),
)
# Empty, repeated and unusable names.
save("names.csv", lines(' name , ,price,price,"{a}""b","li\nne",price 2,', "1,2,3,4,5,6,7,8"))
save("header-only.csv", lines("name,price"))
save("one-column.csv", lines("name", "a", "b"))
save("empty.csv", "")
save("only-empty-rows.csv", lines("", ",,", ""))

# Wrong encodings: the old Persian code page, and Excel's "Unicode text".
save("cp1256.csv", lines("name,price", "پسته,780000"), "cp1256")
save("utf16.txt", "\ufeff" + lines("name\tprice", "پسته\t780000"), "utf-16-le")
# A quote that is never closed.
save("unclosed-quote.csv", 'name,price\r\n"a,1\r\nb,2\r\n')
(HERE / "binary.csv").write_bytes(bytes(range(256)))


# ---- Excel ----

NAMESPACES = " ".join(
    f'xmlns:{short}="urn:oasis:names:tc:opendocument:xmlns:{long}:1.0"'
    for short, long in [
        ("office", "office"),
        ("table", "table"),
        ("text", "text"),
        ("style", "style"),
        ("number", "datastyle"),
    ]
) + ' xmlns:of="urn:oasis:names:tc:opendocument:xmlns:of:1.2"'

# How cells can be formatted: 13 digits with zeros in front, a date, a date
# with a time.
STYLES = """<office:automatic-styles>
<number:number-style style:name="N13"><number:number number:decimal-places="0" number:min-integer-digits="13"/></number:number-style>
<number:date-style style:name="ND"><number:year number:style="long"/><number:text>-</number:text><number:month number:style="long"/><number:text>-</number:text><number:day number:style="long"/></number:date-style>
<number:date-style style:name="NT"><number:year number:style="long"/><number:text>-</number:text><number:month number:style="long"/><number:text>-</number:text><number:day number:style="long"/><number:text> </number:text><number:hours number:style="long"/><number:text>:</number:text><number:minutes number:style="long"/></number:date-style>
<number:time-style style:name="NC"><number:hours number:style="long"/><number:text>:</number:text><number:minutes number:style="long"/></number:time-style>
<style:style style:name="clock" style:family="table-cell" style:data-style-name="NC"/>
<style:style style:name="code13" style:family="table-cell" style:data-style-name="N13"/>
<style:style style:name="date" style:family="table-cell" style:data-style-name="ND"/>
<style:style style:name="time" style:family="table-cell" style:data-style-name="NT"/>
</office:automatic-styles>"""


def cell(value):
    """A str is text, a number is a number, a dict is written as it is."""
    if value is None:
        return "<table:table-cell/>"
    if isinstance(value, bool):
        flag = "true" if value else "false"
        return f'<table:table-cell office:value-type="boolean" office:boolean-value="{flag}"/>'
    if isinstance(value, (int, float)):
        return f'<table:table-cell office:value-type="float" office:value="{value!r}"/>'
    if isinstance(value, str):
        paragraphs = "".join(f"<text:p>{escape(part)}</text:p>" for part in value.split("\n"))
        return f'<table:table-cell office:value-type="string">{paragraphs}</table:table-cell>'
    attributes = " ".join(f"{key}={quoteattr(value[key])}" for key in value)
    return f"<table:table-cell {attributes}/>"


def formula(text):
    return {"table:formula": f"of:={text}"}


def date(value, style="date"):
    return {"table:style-name": style, "office:value-type": "date", "office:date-value": value}


def clock(value, style="clock"):
    return {"table:style-name": style, "office:value-type": "time", "office:time-value": value}


def code13(value):
    return {"table:style-name": "code13", "office:value-type": "float", "office:value": str(value)}


def workbook(name, sheets, kinds):
    tables = "".join(
        f"<table:table table:name={quoteattr(sheet)}>"
        + "".join(f"<table:table-row>{''.join(map(cell, row))}</table:table-row>" for row in rows)
        + "</table:table>"
        for sheet, rows in sheets
    )
    document = (
        f'<?xml version="1.0" encoding="UTF-8"?><office:document {NAMESPACES} '
        f'office:version="1.3" office:mimetype="application/vnd.oasis.opendocument.spreadsheet">'
        f"{STYLES}<office:body><office:spreadsheet>{tables}</office:spreadsheet></office:body>"
        "</office:document>"
    )
    with tempfile.TemporaryDirectory() as folder:
        source = pathlib.Path(folder, f"{name}.fods")
        source.write_text(document, encoding="utf-8")
        for kind in kinds:
            subprocess.run(
                ["libreoffice", f"-env:UserInstallation=file://{folder}/profile", "--headless"]
                + ["--convert-to", kind, "--outdir", folder, str(source)],
                check=True,
                capture_output=True,
            )
            shutil.copy(pathlib.Path(folder, f"{name}.{kind}"), HERE / f"{name}.{kind}")


def numbers(row):
    """The price, the barcode and the copies as Excel would keep them: numbers."""
    name, price, barcode, weight, copies = row
    return [name, int(price), int(barcode), weight, int(copies)]


workbook(
    "products",
    [
        ("Products", [NAMES, *map(numbers, PRODUCTS)]),
        ("Second sheet", [["name", "price"], ["other", 5], [None, None], ["more", 6]]),
        ("Empty", []),
    ],
    ["xlsx", "xls", "ods"],
)

workbook(
    "types",
    [
        (
            "Types",
            [
                ["what", "value"],
                ["integer", 1250000],
                ["fraction", 4.6],
                ["negative", -12.5],
                ["barcode number", 2000000000015],
                ["barcode text", "2000000000015"],
                # "0123456789012" with its 0 dropped, once shown by Excel with the 0.
                ["zero dropped", 123456789012],
                ["zero formatted", code13(123456789012)],
                ["zero text", "0123456789012"],
                ["date", date("2026-12-25")],
                ["date and time", date("2026-12-25T14:30:00", "time")],
                ["time", clock("PT14H30M00S")],
                ["yes", True],
                ["no", False],
                ["sum", formula("1+2")],
                ["price with tax", formula("1250000*1.1")],
                ["tenth", formula("0.1+0.2")],
                ["float noise", formula("100000*1.1")],
                ["joined", formula('"a"&"b"')],
                ["nothing", formula('""')],
                ["not there", formula("NA()")],
                ["by zero", formula("1/0")],
                ["not a number", formula('"a"+1')],
                ["two lines", "first\nsecond"],
                ["spaces", "  kept  "],
                ["persian", "زعفران"],
            ],
        )
    ],
    ["xlsx", "xls", "ods"],
)



def rewrite(name, entry, changes):
    """Replaces texts in one file inside an xlsx or ods file (both are zips)."""
    with zipfile.ZipFile(HERE / name) as old:
        entries = [(info, old.read(info)) for info in old.infolist()]
    with zipfile.ZipFile(HERE / name, "w", zipfile.ZIP_DEFLATED) as new:
        for info, content in entries:
            if info.filename == entry:
                for before, after in changes:
                    assert before.encode() in content, (name, before)
                    content = content.replace(before.encode(), after.encode())
            new.writestr(info, content)


# LibreOffice rounds results and keeps yes and no as 1 and 0. Excel itself
# writes all 17 digits and has real TRUE and FALSE cells, so make these so.
def yes_no(cell_name, value):
    before = f'<c r="{cell_name}" s="0" t="n"><v>{value}</v></c>'
    return (before, before.replace('t="n"', 't="b"'))


rewrite(
    "types.xlsx",
    "xl/worksheets/sheet1.xml",
    [
        yes_no("B13", 1),
        yes_no("B14", 0),
        ("<v>0.3</v>", "<v>0.30000000000000004</v>"),
        ("<v>110000</v>", "<v>110000.00000000001</v>"),
    ],
)

# Broken files.
whole = (HERE / "products.xlsx").read_bytes()
(HERE / "broken.xlsx").write_bytes(whole[: len(whole) // 2])
(HERE / "broken.ods").write_bytes((HERE / "products.ods").read_bytes()[:1000])
(HERE / "broken.xls").write_bytes((HERE / "products.xls").read_bytes()[:600])
save("text.xlsx", "name,price\r\na,1\r\n")
(HERE / "empty.xlsx").write_bytes(b"")
