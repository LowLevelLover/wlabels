# wlabels

[راهنمای فارسی](README.fa.md)

wlabels is a label designer for TSPL label printers (300 dpi, up to 108 mm
wide). It has a window, where you make a label with the mouse and print it, and
a `wlabels` command, which previews and prints the same label files.

## Download

[Releases](https://github.com/LowLevelLover/wlabels/releases) has both programs
for Linux (x86-64, Ubuntu 22.04 or newer, Debian 12 or newer). They need
WebKitGTK for the window and CUPS for printing:

```sh
sudo apt install libwebkit2gtk-4.1-0 cups-client
tar -xzf wlabels-linux-x86_64.tar.gz
./wlabels/wlabels-app
```

## Build

The project uses Nix. Enter the dev shell and build the command:

```sh
nix develop
cargo build --release
```

Build the window in the same shell, then start it there:

```sh
npm ci --prefix ui
cargo tauri build --no-bundle
./target/release/wlabels-app
```

`cargo test` runs the tests of the library and the command. Run them inside the
dev shell: they read the barcodes back with `zbarimg`.

## The window

The window speaks English and Persian: the button **فارسی** or **English** at
the top switches. At first it follows the language of your system.

Add objects with the buttons on the left, and change the selected one on the
right (in Persian the other way round). The buttons at the top show their keys. These are not shown anywhere:

- **Alt** while dragging switches snapping off.
- A double click on an object of a group selects only that object.
- **Shift** with a click adds an object to the selection, or takes it out.
- **Ctrl** and the mouse wheel zoom.
- The arrow keys move the selected objects by 0.5 mm, with **Shift** by 5 mm.
- **Page Up** and **Page Down** show the label of another row of the list.

**Group** (Ctrl+G) joins the selected objects: from then on they are selected,
moved, aligned, copied and deleted as one. A group put into another group becomes
part of it. **Ungroup** (Ctrl+Shift+G) takes a group apart.

With **Lock aspect ratio** in its settings, an object keeps its width and height
in proportion when you change its size, with the mouse or in the fields. A new
picture is locked from the start.

If you do not want the movements of the window, switch off the animations in the
settings of your system.

## Lists

With a list you print one label for each product. Press **List** (Ctrl+L) and
open a CSV or Excel file (`.csv`, `.tsv`, `.txt`, `.xlsx`, `.xlsm`, `.xls` or
`.ods`). The first row holds the names of the columns, every other row is one
product, and empty rows are skipped. A CSV file must be UTF-8 (in Excel: "CSV
UTF-8"). [examples/products.json](examples/products.json) is a label with the
list [examples/products.csv](examples/products.csv).

Write `{name}` in a text, barcode or QR code to get the value of the column
`name` there; the buttons under the field do it for you. `{today}` is today's
date, also without a list.

You can change values and add rows and columns in the window. **Save list**
writes the CSV file. An Excel file is never written: its list is saved as a new
CSV file, which the label uses from then on. The file is read again when the
label is opened and before each print.

### Columns and formulas

The gear of a column says how its values are shown: as text, a number (with
Persian digits, separated thousands and a fixed number of decimals), a date or
a barcode. A column can also have a formula, one for all rows, that calculates
its values:

```
{price} * 1.1
round({price} * 1.1, -3)
months({today}, 6)
{name} & " " & {weight}
```

A formula has `+ - * /`, brackets, numbers, `"text"` and names of columns. `&`
joins texts, with each column as the label shows it. `round(x, digits)` rounds
as in Excel, and `months(date, n)` adds Persian months. A date and a number
give a date that many days later or earlier, and two dates subtracted give the
number of days between them.

### Printing a list

Choose which rows are printed (all, the one on the label, the ticked ones, or
rows such as `1-5, 8`; of these all, odd or even), the copies of each (from a
column or a fixed number) and their order (1 1 2 2 or 1 2 1 2, and last row
first if you like). A row with 0 copies is left out. The button says how many
labels come out. Every row to print is shown as a picture:

- **Red** cannot be printed. While a row to print is red, nothing is printed.
- **Yellow** can be printed, but look at it first: a text was made smaller to
  fit, a value lies on another object, or a value is empty.

## The command

```sh
# Save a picture of the label.
./target/release/wlabels preview examples/test-label.json label.png

# Print it: label file, printer name, number of copies.
./target/release/wlabels print examples/test-label.json MY-PRINTER 1
```

`lpstat -e` lists the names of your printers.

The command cannot fill in values. It refuses a label with a list, a formula or
`{today}`: print such a label from the window.

## Label files

All sizes are in millimetres. `gap_mm` is the space between two labels on the
roll. Each object is drawn inside its own box: `x_mm` and `y_mm` are the top
left corner of the box, `width_mm` and `height_mm` are its size.
[examples/all-objects.json](examples/all-objects.json) is a label with every
kind of object.

`rotation` on the label says how far it is turned clockwise when it is put on
the roll: 90, 180 or 270 degrees (the default is 0). Use it for an upright label
on a wide roll: a 60 x 100 label with `"rotation": 270` prints on a 100 x 60
roll. `width_mm` and `height_mm` stay the label as you read it, and so does the
preview. Across the roll a label is at most 108 mm, along the roll at most
2286 mm.

`rotation` turns the content of any object clockwise by 90, 180 or 270 degrees
(the default is 0). The box stays the box as you see it on the label, so for 90
and 270 the content is drawn as wide as the box is high.

`lock_aspect` on any object is only for the window: with `true`, the width and
height stay in proportion when the size is changed there. The default is `false`.

`group` on any object is also only for the window: objects with the same number
are one group there. Leave it out for an object that is in no group.

```json
{
  "width_mm": 100,
  "height_mm": 60,
  "gap_mm": 2,
  "objects": [
    { "type": "text", "x_mm": 5, "y_mm": 3, "width_mm": 90, "height_mm": 13,
      "text": "برچسب آزمایشی", "size_pt": 24, "weight": 700 },
    { "type": "code128", "x_mm": 15, "y_mm": 20, "width_mm": 70, "height_mm": 17,
      "data": "WLABELS-0123456789" },
    { "type": "qr", "x_mm": 5, "y_mm": 40, "width_mm": 15, "height_mm": 15,
      "data": "wlabels-test" }
  ]
}
```

**List** (`"list"`, only for a label with a list):

```json
"list": { "file": "products.xlsx", "sheet": "Sheet1" },
"columns": {
  "price": { "show": "number", "persian_digits": true, "thousands": true,
             "decimals": 0, "formula": "{price} * 1.1" },
  "expiry": { "show": "date", "style": "persian", "formula": "months({today}, 6)" }
}
```

`file` is relative to the folder of the label when the list lies in it or below
it, else it is the full path. `sheet` is only for Excel files.

**Columns** (`"columns"`): the settings of the columns, by name. A setting with
its default is left out. A column with a formula that is not in the list is a
calculated column.

| Field | Meaning |
|---|---|
| `show` | `text` (the default), `number`, `date` or `barcode`. A barcode must have 13 digits with the right last one. |
| `persian_digits` | For text and numbers. The default is `false`. |
| `thousands` | For numbers: 1,250,000. The default is `false`. |
| `decimals` | For numbers: 0 to 6 digits after the point. Left out: as in the list. |
| `style` | For dates: `persian` (the default, ۱۴۰۵/۱۰/۰۴), `persian_month` (۴ دی ۱۴۰۵) or `gregorian` (2026-12-25). |
| `formula` | Calculates the value. |

**Text** (`"type": "text"`)

| Field | Meaning |
|---|---|
| `text` | The text. Lines wrap at words, then the text shrinks until it fits. Phone and card numbers with spaces or dashes keep the order in which they were typed, also inside a Persian line. |
| `size_pt` | The largest font size. |
| `font` | `Dastkhat` (the default, built in) or the name of an installed font. |
| `weight` | 100 to 900. The default is 400, bold is 700. If the font does not have this weight, the nearest one is used. A variable font (all weights in one file) prints in its normal weight. |
| `align` | `left`, `center` or `right`. If not set, Persian text and Persian numbers go right, Latin text goes left. |
| `vertical_align` | `top`, `middle` (the default) or `bottom`. |

**Code 128** (`"type": "code128"`): `data` holds English letters, digits and
signs. `show_text` prints the value under the bars; it is `true` by default.
The bars must be at least 3 mm high, and the value takes 4 mm more.

**QR code** (`"type": "qr"`): `data` can hold any text, also Persian.

**EAN-13** (`"type": "ean13"`), the barcode of shop products: `data` is 12 or
13 digits. With 12 digits the check digit is added; with 13 the last one must be
right. A value from a list must have all 13 digits. `show_text` prints the
digits under the bars; it is `true` by default.

**Rectangle** (`"type": "rectangle"`): an outline `line_mm` thick, or all black
if `filled` is `true`. `corner_mm` is the radius of rounded corners; the default
is 0, and it is never more than half of the shorter side.

**Ellipse** (`"type": "ellipse"`): `line_mm` and `filled`, as for a rectangle.

**Line** (`"type": "line"`): the whole box is black, so its short side is the
thickness of the line.

**Image** (`"type": "image"`): `data` is a PNG or JPEG file written as base64.
The picture is as big as fits in the box, in its own shape, and in the middle.
See-through parts are white. A phone photo is turned the right way up. `style`
says how it becomes black and white: `sharp` (the default, for logos) makes
everything darker than half grey black, `smooth` does the same and takes the
stair steps out of the edges (for logos with too few pixels), `dots` uses many
small dots that look like grey (for photos, and for drawings with shading). Do
not use `smooth` for a picture of a barcode or QR code: it rounds the corners a
little.

`lightness` from -100 to 100 (0 by default) changes how many of the greys become
black. On paper the ink spreads a little: if a print is too dark, make it
lighter. Two more fields are only for `dots`. `detail` from 0 to 100 (50 by
default) says how much thin lines and edges stand out. `dot_size` is `small`
(the default, the finest picture), `medium` or `large`: bigger dots help when
the printer leaves out single dots.

## Future plans

These features are planned, not built yet. Each section has a complete plan in
[roadmap](roadmap/README.md), which is built with the `/agent-team` skill of
Claude Code.

**[Barcodes](roadmap/barcodes.md)**

- UPC-A, UPC-E, EAN-8 and ISBN
- ITF-14, Code 39, Code 93 and Codabar
- Data Matrix, PDF417 and Aztec
- GS1-128, GS1 Data Matrix and GS1 DataBar
- MSI and postal codes
- Font, size and place of the text of a barcode

**[Editing](roadmap/editing.md)**

- Copy, cut and paste, also between two labels
- Bring to front and send to back
- Lock objects, and objects that are not printed
- Flip objects
- Recent files, a grid, and inches

**[Shapes and pictures](roadmap/shapes-and-pictures.md)**

- SVG, BMP, GIF and WebP pictures
- Another picture for every row of a list
- Diagonal, dashed and dotted lines
- Triangle, star, arrow and more shapes, and shadows
- Tables

**[Text](roadmap/text.md)**

- Italic, underline, line spacing, and how lines break
- White text on black
- Several styles in one text
- Lines without a value are left out
- A library of symbols
- Text effects, and text around shapes

**[Data](roadmap/data.md)**

- The time, and more ways to write a date
- Conditions in formulas, and objects that are shown only when a condition is
  true
- Own values without a list
- Values that are typed or scanned when you print
- Serial numbers that go on from the last print

**[Printing and labels](roadmap/printing.md)**

- Darkness, speed and position for each printer
- The state of the printer, and a log of what was printed
- PDF and PNG files
- Several labels side by side on a roll
- Round and oval labels, continuous rolls and black marks
- Other printers: 203 and 600 dpi, ZPL, and normal printers
- Sheets of labels

**[Templates, the command, Windows and Mac](roadmap/templates-and-platform.md)**

- Common label sizes, and your own
- Ready-made designs
- Lists, formulas and values in the `wlabels` command
- wlabels for Windows and macOS

## Licence

wlabels is free software under the [GNU General Public License](LICENSE),
version 3 or later.

The built-in Dastkhat font is under the
[SIL Open Font License](assets/fonts/OFL.txt).
