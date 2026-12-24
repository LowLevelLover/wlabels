# wlabels

wlabels draws labels from a JSON file and prints them on a TSPL label printer
(300 dpi, up to 108 mm wide). It can also save a label as a PNG picture, so you
can look at it before you print. A visual designer is planned.

## Build

The project uses Nix. Enter the dev shell and build:

```sh
nix develop
cargo build --release
```

`cargo test` runs the tests. Run them inside the dev shell: they read the
barcodes back with `zbarimg`.

## Use

```sh
# Save a picture of the label.
./target/release/wlabels preview examples/test-label.json label.png

# Print it: label file, printer name, number of copies.
./target/release/wlabels print examples/test-label.json MY-PRINTER 1
```

`lpstat -e` lists the names of your printers.

## Label files

All sizes are in millimetres. `gap_mm` is the space between two labels on the
roll. Each object is drawn inside its own box: `x_mm` and `y_mm` are the top
left corner of the box, `width_mm` and `height_mm` are its size.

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

## Licence

wlabels is free software under the [GNU General Public License](LICENSE),
version 3 or later.

The built-in Dastkhat font is under the
[SIL Open Font License](assets/fonts/OFL.txt).
