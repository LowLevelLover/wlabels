# Barcodes

Every barcode that gLabels, Label LIVE and BarTender UltraLite have and wlabels
does not. The bars come from libraries, not from encoders of our own.

Read [the rules for every part](README.md#rules-for-every-part) first.

| Part | What | Type this |
|---|---|---|
| 1 | Shop and carton codes, and the text under the bars | `/agent-team Build part 1 of roadmap/barcodes.md, 1 review round` |
| 2 | 2D codes and GS1 | `/agent-team Build part 2 of roadmap/barcodes.md, 1 review round` |
| 3 | MSI and postal codes | `/agent-team Build part 3 of roadmap/barcodes.md, 1 review round` |

## Features

- **Shop codes:** UPC-A, UPC-E, EAN-8, ISBN
- **Carton and stock codes:** ITF-14, Code 39, Code 93, Codabar
- **2D codes:** Data Matrix, PDF417, Aztec
- **GS1:** GS1-128, GS1 Data Matrix, and GS1 DataBar in all its forms
- **MSI**
- **Postal codes:** POSTNET, PLANET, Intelligent Mail, Royal Mail (RM4SCC), KIX,
  Australia Post, Japan Post, Royal Mail Mailmark
- **The text of a barcode:** its font, its size, and above or below the bars

## What is there today

- Three kinds of object: `Code128`, `Qr` and `Ean13` (`src/label.rs:150-180`).
- `src/barcode.rs`: `encode` (124) asks `rxing` for the smallest matrix,
  `draw_modules` (137) draws it, `draw_value` (75) writes the value,
  `check_bar_height` (66) wants bars of at least 3 mm.
- `src/ean13.rs`: `draw_bars` (61) with the longer guard bars, `draw_digits` (92),
  `check_13_digits` (122) for values from a list, `full_ean13` (139) for the check
  digit.
- `ui/src/lib/components/settings/BarcodeSettings.svelte`: data, columns and "Show
  the value".

## The libraries

All of this was tried out on 2026-12-26 in a small program, and compared with
Zint 2.16 and with the readers ZXing-C++ and `zbarimg`.

| Library | For | Result |
|---|---|---|
| `rxing` 0.9 (already used) | UPC-A, UPC-E, EAN-8, ITF-14, Code 39, Code 93, Codabar, GS1-128, Data Matrix, PDF417, Aztec | The linear codes have the same bars as Zint, and all of them can be read. For part 2 add the features `datamatrix`, `pdf417` and `aztec`. |
| `anyd` 0.3.1 (MIT, no dependencies of its own) | DataBar, MSI, postal codes | The same bars as Zint for all that were compared: DataBar Omni, Limited, Stacked and Expanded, MSI, Intelligent Mail, RM4SCC, KIX, POSTNET, PLANET. Not compared: Stacked Omni, Expanded Stacked, Australia Post, Japan Post, Mailmark. |
| `qrcode-ai-gs1` 0.14.2 (MIT and Apache-2.0) | Checking GS1 data | Finds a wrong check digit, wrong lengths, wrong dates, wrong letters and unknown identifiers. |

```toml
anyd = { version = "0.3.1", default-features = false, features = ["std", "encode", "databar", "msi", "postal"] }
qrcode-ai-gs1 = "0.14.2"
```

`anyd` and `qrcode-ai-gs1` are young and have few users. So their bars are checked
against fixed patterns from Zint in the tests, and `Cargo.lock` holds the exact
version. Not taken: `bwipp-rs` (does not fit the `image` version of wlabels),
`barcodes` (no MSI and no POSTNET), `zint-sys` (C code).

What the trial showed, and what the code must do:

- **Persian text.** Data Matrix, PDF417 and Aztec only hold it with
  `CharacterSet: Some("UTF-8")`. Data Matrix also needs
  `DataMatrixCompact: Some(true)`, without it rxing gives an error. With both, ZXing
  read back `سلام ۱۲۳ کالا` from all three. As for the QR code
  (`src/barcode.rs:107`), set this only when the data is not ASCII.
- **GS1-128** is Code 128 with `\u{f1}` as FNC1 at the start and between the
  fields. **GS1 Data Matrix** takes `Gs1Format: Some(true)` and `\u{1d}` between the
  fields.
- **rxing's PDF417** matrix already has rows of the right height, so it is drawn
  like a QR code, with square modules.
- **anyd** gives one row of modules for each row of a stacked or postal code. The
  height of the rows is ours to add. POSTNET and PLANET have an empty third row:
  leave it out.
- `zbarimg` cannot read Aztec, Data Matrix, PDF417, DataBar Limited, MSI and postal
  codes. ZXing-C++ reads the first four. No reader at hand reads MSI and postal.

## Design

### The label file

Code 128, QR and EAN-13 stay the types they are. All new codes are one new type,
because they have the same settings and differ only in `kind`:

```json
{ "type": "barcode", "kind": "ean8", "x_mm": 5, "y_mm": 5, "width_mm": 30,
  "height_mm": 15, "data": "9638507", "show_text": true,
  "value_font": "Dastkhat", "value_size_pt": 7, "value_place": "below" }
```

```rust
// src/label.rs
pub struct Barcode {
    #[serde(flatten)] pub area: Area,
    pub kind: Kind,
    pub data: String,
    /// Print the value beside the bars. A 2D or postal code never has one.
    #[serde(default = "default_show_text")] pub show_text: bool,
    #[serde(flatten)] pub value: ValueText,
}

#[serde(rename_all = "snake_case")]
pub enum Kind {
    // Part 1
    UpcA, UpcE, Ean8, Isbn, Itf14, Code39, Code93, Codabar,
    // Part 2
    DataMatrix, Pdf417, Aztec, Gs1_128, Gs1DataMatrix, DatabarOmni, DatabarStacked,
    DatabarStackedOmni, DatabarLimited, DatabarExpanded, DatabarExpandedStacked,
    // Part 3
    Msi, Postnet, Planet, IntelligentMail, Rm4scc, Kix, AustraliaPost, JapanPost, Mailmark,
}

/// How the value of a barcode is written.
pub struct ValueText {
    pub value_font: String,      // DEFAULT_FONT
    pub value_size_pt: f32,      // 7
    pub value_place: ValuePlace, // Below (default) or Above
}
```

- `ValueText` is also flattened into `Code128` and `Ean13`. Every field has a
  default and is left out when it has it, so old files do not change. That two
  flattened structs still refuse an unknown field needs a test (check 3).
- `Object::kind()` gives the name of the `Kind` for a barcode, so a message says
  "Object 2 (ean8) …".
- `value_size_pt` is checked like `size_pt`. The height of the value is
  `VALUE_HEIGHT_MM * value_size_pt / 7.0`, which is 4 mm for 7 pt, as today.
- UPC-A, UPC-E, EAN-8, ISBN and EAN-13 write their digits between the guard bars, at
  a size that follows the bars. For them only the font can be chosen. The window
  does not show size and place for them.

### Drawing: `src/codes.rs` (new)

```rust
/// The bars of a code, before they have a size.
struct Bars {
    /// From top to bottom. A simple barcode has one row.
    rows: Vec<Vec<bool>>,
    /// The height of each row in modules. 0 takes the height that is left.
    heights: Vec<i32>,
    /// The white modules that a scanner needs: left, right, above and below.
    white: (i32, i32, i32),
}

pub fn draw_barcode(bitmap: &mut Bitmap, barcode: &Barcode, fonts: &mut FontSystem) -> Result<(), String>
```

`draw_barcode` checks the data, gets the `Bars`, picks the largest whole number of
dots for a module that fits (at least `SMALLEST_MODULE_DOTS`), and draws bars and
value. `draw_code128` becomes one more user of the same drawing, and its picture must
not change by one dot.

The EAN family keeps its own drawing in `src/ean13.rs`, which becomes `src/ean.rs`.
`draw_bars` and `draw_digits` take a layout instead of constants:

| Kind | Modules | White left, right | Long guard bars (modules) | Digits: which, from module, how wide |
|---|---|---|---|---|
| EAN-13, ISBN | 95 | 11, 7 | 0-2, 45-49, 92-94 | 1st: -10, 8; 2-7: 3, 42; 8-13: 50, 42 |
| EAN-8 | 67 | 7, 7 | 0-2, 31-35, 64-66 | 1-4: 3, 28; 5-8: 36, 28 |
| UPC-A | 95 | 9, 9 | 0-9, 45-49, 85-94 | 1st: -9, 7; 2-6: 10, 35; 7-11: 50, 35; 12th: 97, 7 |
| UPC-E | 51 | 9, 7 | 0-2, 45-50 | 1st: -9, 7; 2-7: 3, 42; 8th: 52, 6 |

### The kinds of part 1

| Kind | Data | From a list | Details |
|---|---|---|---|
| UPC-A | 11 digits, or 12 with the right last one | all 12 | |
| UPC-E | 7 digits, or 8 with the right last one; the first is 0 or 1 | all 8 | The check digit is the one of the long form. |
| EAN-8 | 7 digits, or 8 with the right last one | all 8 | |
| ISBN | 13 digits that start with 978 or 979, or an old ISBN with 10; dashes and spaces are allowed | the same | Drawn as EAN-13. Above the bars stands `ISBN` and the data as it was typed, 4 mm high. A 10-digit ISBN becomes `978` + 9 digits + a new check digit; its own last digit (0-9 or X) is checked first. |
| ITF-14 | 13 digits, or 14 with the right last one | all 14 | 10 white modules on each side. A black bar above and below the bars, 2 modules thick, over the whole width with the white borders. |
| Code 39 | capital letters, digits, space and `- . $ / + %` | | The value is shown without the `*` at both ends. |
| Code 93 | ASCII | | |
| Codabar | digits and `- $ : / . +`, and if you like a letter A-D at both ends | | Without these letters, `A` is added at both ends. |

`gtin_check_digit(digits: &str) -> char` in `src/ean.rs` gives the last digit for
EAN-8, UPC-A, EAN-13, ITF-14 and DataBar: from the right, the digits count three
times and once in turn. `full_ean13` uses it too.

A value from a list must have all digits for the kinds that say so, as for EAN-13
today (`src/fill.rs:35-41`). `check_13_digits` becomes `check_all_digits(data,
wanted: usize)`.

### The kinds of part 2

| Kind | Data | Details |
|---|---|---|
| Data Matrix | any text | Square. 1 white module around it. |
| PDF417 | any text | 2 white modules around it. |
| Aztec | any text | No white border needed; 1 module is kept free. |
| GS1-128, GS1 Data Matrix | `(01)09506000134352(17)261231(10)ABC123` | GS1-128 is at most 48 characters without the brackets. |
| DataBar Omni, Stacked, Stacked Omni | 13 digits, or 14 with the right last one | Heights in modules: 33; 5+1+7; 33+1+1+1+33 |
| DataBar Limited | the same, first digit 0 or 1 | 10 |
| DataBar Expanded, Expanded Stacked | GS1 data in brackets | 34; 34+1+1+1+34 and so on, with 2 pairs per row (`columns_per_row` 2) |

The heights of DataBar are the smallest ones of the standard (ISO/IEC 24724, also in
the GS1 General Specifications). A one-row code may be higher, so it fills its box.
**They were written from memory: compare them with the output of Zint first.**

**GS1 data** is typed with brackets, as it is printed. `src/gs1.rs` (new):

```rust
/// The fields of "(01)0950…(10)ABC", or what is wrong with them.
pub fn read_gs1(data: &str) -> Result<Vec<(String, String)>, String>
/// The fields with a separator after each one that needs it.
pub fn join_gs1(fields: &[(String, String)], separator: char) -> String
```

- `read_gs1` splits at the brackets, joins the fields with `\u{1d}` after every one,
  and gives them to `qrcode_ai_gs1::parse_element_string`. Its `issues` are the
  errors, and `element_string_of` gives the text with only the separators that are
  needed.
- Take only the first issue, as `has wrong GS1 data. ({issue})`. The part in the
  brackets is in English also in the Persian window, as for a damaged picture today
  (`messages-persian.ts`, "damaged or too big picture").
- A `(` inside a value cannot be written. That is a known limit.
- The value under the bars is the data as typed, with its brackets.

### The kinds of part 3

**MSI:** digits. The check digit is mod 10 (`MsiCheck::Mod10`) and is shown in the
value. 12 white modules on each side.

**Postal codes** have a fixed size on paper, so they do not fill their box: they are
drawn in the middle, and a box that is too small is an error. One module is 7 dots
(0.59 mm), a bar is one module and so is the space after it, which gives 21.4 bars per
inch.

| Kind | Data | Rows, in dots from top to bottom |
|---|---|---|
| POSTNET, PLANET | 5, 9 or 11 digits; 11 or 13 digits | 22 (tall bars only), 15 |
| Intelligent Mail | 20 digits, then 0, 5, 9 or 11 digits after a space | 14, 15, 14 |
| RM4SCC, KIX | capital letters and digits | 21, 15, 21 |
| Australia Post | 8 digits, then the customer information | 21, 15, 21 |
| Japan Post | digits, capital letters and `-` | 21, 15, 21 |
| Mailmark | 22 or 26 characters | 21, 15, 21 |

**These sizes are not checked yet.** The lead looks up the rules of each post (USPS
Publication 197 and the Intelligent Mail specification, Royal Mail, Australia Post,
Japan Post) and corrects the table first. Australia Post asks for closer bars, which
may need another module size.

### The window

- **AddBar:** one new button **More codes** (`کدهای دیگر`) below EAN-13. It adds a
  `barcode` of the kind `code39` with the data `12345678`, 50 x 15 mm.
- **BarcodeSettings:** for a `barcode`, a select **Kind** (`نوع کد`) on top, in the
  groups Shop, Cartons and stock, 2D, GS1 and Postal. With another kind, data that
  is still the sample of the old kind becomes the sample of the new one
  (`SAMPLES: Record<Kind, string>` in `label.ts`). Data that the user typed stays,
  and the error says what is wrong with it.
- Below "Show the value": **Font**, **Size (pt)** and **Place** (`Below`, `Above`),
  only when the value is shown and only for the kinds that can have them. Reuse
  `FontPicker`, `NumberField` and `Choice`.
- `drawnWith` (`list.svelte.ts:107`) also takes `barcode`.

| Key | English | Persian |
|---|---|---|
| `objectNames.barcode` | More codes | کدهای دیگر |
| `namesInSentence.barcode` | barcode | بارکد |
| `settings.kind` | Kind | نوع کد |
| `settings.kinds.shop` | Shop | فروشگاهی |
| `settings.kinds.stock` | Cartons and stock | کارتن و انبار |
| `settings.kinds.square` | 2D | دوبعدی |
| `settings.kinds.gs1` | GS1 | GS1 |
| `settings.kinds.postal` | Postal | پستی |
| `settings.valuePlace` | Place of the value | جای نوشته |
| `settings.below`, `settings.above` | Below, Above | پایین، بالا |

The names of the codes (Data Matrix, ITF-14 …) are the same in both languages: add
them to `names` in `persian.test.ts:39`.

### Messages of the core

| English | Persian |
|---|---|
| `needs {short} or {long} digits.` | `باید {short#} یا {long#} رقم داشته باشد.` |
| `needs {wanted} digits, but the list gives {found}. Excel drops a 0 in front: store the column as text.` | as the line for EAN-13 today, with `{wanted#}` |
| `must start with 0 or 1.` | `باید با ۰ یا ۱ شروع شود.` |
| `is not an ISBN. It has 10 digits, or 13 that start with 978 or 979.` | `شابک نیست. شابک ۱۰ رقم دارد، یا ۱۳ رقم که با ۹۷۸ یا ۹۷۹ شروع می‌شود.` |
| `has characters that {code} cannot hold.` | `نویسه‌هایی دارد که در {code} جا نمی‌گیرد.` |
| `must be written as (01)09506000134352(10)ABC.` | `باید به این شکل نوشته شود: (01)09506000134352(10)ABC` |
| `has wrong GS1 data. ({issue})` | `داده‌های GS1 اشتباهی دارد. ({issue})` |

## Tasks

**Part 1**

1. Core: `ValueText`, `Barcode`, `Kind` in `src/label.rs`, with all checks.
2. Core: `src/ean13.rs` becomes `src/ean.rs` with the layouts, `gtin_check_digit`
   and `check_all_digits`.
3. Core: `src/codes.rs` with `Bars`, and Code 128 moved onto it. `fill.rs`,
   `render.rs` and `painter.rs:222` know the new type.
4. Window: types, samples, the button and the settings.
5. Texts, messages and documents.

**Part 2**

1. Core: features of `rxing`, `anyd` and `qrcode-ai-gs1` in `Cargo.toml`; the three
   2D codes.
2. Core: `src/gs1.rs`, GS1-128 and GS1 Data Matrix.
3. Core: DataBar.
4. Window: the new kinds, their groups and samples; texts and documents.
5. Tests: ZXing-C++ in `flake.nix`:
   `(pkgs.python3.withPackages (p: [ p.zxing-cpp p.pillow ]))`, and a helper beside
   `read_codes` in `tests/core/helpers.rs:217`.

**Part 3**

1. The sizes of the postal codes, from the rules of each post.
2. Core: MSI and the postal codes.
3. Window, texts and documents.
4. Tests: fixed patterns from Zint in `tests/data/zint/`, made once with
   `nix shell nixpkgs#zint-qt -c zint --dump`. The command that made each file stands
   in the test.

## Checks

Part 1:

1. `test` The files in `examples/` give the same bitmap and the same TSPL bytes as
   before.
2. `test` `zbarimg` reads every kind back with the right data: UPC-A
   `03600029145` → `036000291452`, UPC-E `0123456` → `01234565`, EAN-8 `9638507` →
   `96385074`, ISBN `978-0-306-40615-7` and
   `0-306-40615-2`, both → `9780306406157`, ITF-14 `0952123454321` →
   `09521234543213`, Code 39 `ABC-1234`, Code 93 `ABC-1234`, Codabar `A123456B`. Each
   also turned by 90 degrees. Some kinds must be switched on first:
   `zbarimg --set enable=1`.
3. `test` An unknown field in a `barcode` and in a `code128` is refused, and a
   `code128` with all defaults is written without the `value_…` fields.
4. `test` A wrong last digit gives `has a wrong last digit. It should be 4.`
5. `test` In a list, the EAN-8 value `638507` stops the print and says that Excel
   drops a 0.
6. `test` A module below 2 dots gives `is too wide for its box. Make the box wider.`
7. `test` The value above the bars leaves the bars as high as below them, and 14 pt
   takes 8 mm.
8. `browser` **More codes** adds a Code 39. Another kind changes the sample data; typed
   data stays.
9. `browser` The same in Persian; undo takes back one step for each choice.

Part 2:

10. `test` ZXing reads Data Matrix, PDF417 and Aztec with `WLABELS-12345` and with
    `سلام ۱۲۳ کالا`.
11. `test` ZXing reads `(01)09506000134352(10)ABC123(17)261231` from GS1-128 and GS1
    Data Matrix as `010950600013435210ABC123<GS>17261231`: the separator stands only
    behind the field without a fixed length.
12. `test` `(01)09506000134353` is refused because of its check digit, `(17)261331`
    because of the month, `0109506000134352` because the brackets are missing.
13. `test` ZXing reads all six DataBar kinds, and their bars are those of Zint.
14. `test` DataBar Limited with `19521234543210` works, with a first digit 2 it is
    refused.
15. `browser` A GS1-128 with `(01){code}(17){expiry}` shows the values of the row.

Part 3:

16. `test` MSI `1234567` and every postal code have the bars of Zint, row by row.
17. `test` A postal code in a box of 100 x 30 mm has the same size as in the smallest
    box that fits.
18. `browser` Every kind can be added, moved, turned and saved, and opens again.

## Known limits

- No 2 or 5 digit add-on for EAN and UPC, and no check digit for Code 39.
- Code 128, QR and EAN-13 cannot be changed into another kind: delete and add.
- MSI and postal codes are compared with Zint, but no reader at hand reads them.

## Open questions

1. Part 1: does a new "More codes" object start as Code 39 (recommended), or should
   the button first open a list of all kinds?
2. Part 3: are all eight postal codes needed? KIX, RM4SCC, POSTNET, PLANET and
   Intelligent Mail were compared with Zint. Recommended: all, but the other three only
   if their pattern also matches Zint.
