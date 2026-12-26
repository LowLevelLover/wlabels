# Printing and labels

Printer settings, a log, PDF and pictures, several labels side by side, round labels,
rolls without gaps, other printers, and sheets.

Read [the rules for every part](README.md#rules-for-every-part) first.

| Part | What | Type this |
|---|---|---|
| 1 | Darkness, speed, position, status, log | `/agent-team Build part 1 of roadmap/printing.md, 2 review rounds` |
| 2 | PDF and PNG, side by side on a roll | `/agent-team Build part 2 of roadmap/printing.md, 2 review rounds` |
| 3 | Round labels, continuous rolls, black marks | `/agent-team Build part 3 of roadmap/printing.md, 1 review round` |
| 4 | Other printers: 203 and 600 dpi, ZPL, normal printers | `/agent-team Build part 4 of roadmap/printing.md, 2 review rounds` |
| 5 | Sheets of labels | `/agent-team Build part 5 of roadmap/printing.md, 1 review round` |

Part 5 needs parts 2 and 4.

## Features

- **Darkness, speed and a small shift of the position,** remembered for each printer
- **The state of the printer** (ready, no paper, stopped) and **a log** of what was printed
- **PDF and PNG:** save the labels instead of printing them
- **Several labels side by side** on a roll
- **Round and oval labels,** also with a hole (CD)
- **Continuous rolls** and rolls **with black marks**
- **Other printers:** TSPL with 203 and 600 dpi, ZPL (Zebra), and every normal printer
- **Sheets of labels** on a normal printer: first label to use, crop marks, outlines, mirrored

## What is there today

- `src/tspl.rs`: `job_start` (14) sends `SIZE`, `GAP`, `SET TEAR ON`, `SET CUTTER OFF`, `SET PEEL
  OFF`; `picture` (30) turns the bitmap the way it lies on the roll and sends `CLS` and `BITMAP`;
  `add_label` (45) sends `PRINT 1,n`. No darkness and no speed: the printer keeps its own.
- `src/printer.rs`: `names` with `lpstat -e`, `send` with `lp -d <printer> -o raw`.
- `print_labels` (`app/src/commands.rs:189`): draws every row first, then builds one job.
- 300 dpi is one constant (`DOTS_PER_INCH`, `src/bitmap.rs:5`), used by `mm_to_dots`, `text.rs`,
  `ean13.rs`, `painter.rs`, and as `DOTS_PER_MM` in `ui/src/lib/label.ts:10`.
- `MAX_ACROSS_MM` 108 and `MAX_ALONG_MM` 2286 (`src/label.rs:10`).
- The window keeps the last printer in `localStorage`.

## What the printers understand

**TSPL**, from the official TSC manual (TSPL/TSPL2, 3.0):

| Command | Meaning |
|---|---|
| `DENSITY n` | Darkness 0 to 15, 8 is usual |
| `SPEED n` | Inches per second; which values work depends on the printer |
| `GAP m mm,n mm` | Gap between labels. `GAP 0,0` is a continuous roll. |
| `BLINE m mm,n mm` | Height of the black mark, and an extra feed |
| `REFERENCE x,y`, `SHIFT y`, `OFFSET m mm` | Move the picture or the paper. Not on all printers, and a wrong `OFFSET` can jam the paper: **not used**. |
| `<ESC>!?` | Asks for the state. `lp` cannot bring the answer back: **not used**. |

The printer of the user (4BARCODE 4B-3044TH, queue `4B-3044TH`) has a driver that offers speeds 2
to 6, darkness 0 to 15, and 300 or 203 dpi.

**ZPL.** The pages of Zebra could not be read by a program, so these facts come from
[rfid-me](https://rfid-me.pages.dev/reference/zpl/) and the summary of
[Labelary](https://labelary.com/reference.html). **Check each one with Zebra's own guide before it
is used:**

| Command | Meaning |
|---|---|
| `^XA … ^XZ` | Start and end of a label |
| `^PWn`, `^LLn` | Width and length in dots |
| `^GFA,b,b,r,hex` | A picture: b bytes in all, r bytes in a row, as hexadecimal digits, the first dot in the highest bit. **Not confirmed:** that a 1 is black. |
| `^PQn` | Number of copies |
| `~SDnn` | Darkness 0 to 30. `^MD` only changes it by -30 to 30. |
| `^PRn` | Speed 1 to 14 inches per second |
| `^MNt` | `Y` gap, `M` black mark, `N` continuous |

## Design of part 1

### Settings of a printer

They belong to the printer and not to the label, and the `wlabels` command needs them as well. So
they stand in a file of their own, `printers.json` in the settings folder of the user
(`~/.config/wlabels/`; library `dirs` 7, which Tauri already uses):

```json
{ "4B-3044TH": { "darkness": 10, "speed": 3, "shift_x_mm": 0.5, "shift_y_mm": -1 } }
```

```rust
// src/settings.rs (new)
#[serde(default, deny_unknown_fields)]
pub struct PrinterSettings {
    pub darkness: Option<u8>,   // 0 to 15. Not set: the printer keeps its own.
    pub speed: Option<f32>,     // inches per second, above 0 and at most 14
    pub shift_x_mm: f32,        // -10 to 10
    pub shift_y_mm: f32,
}
pub fn read(printer: &str) -> Result<PrinterSettings, String>
pub fn write(printer: &str, settings: &PrinterSettings) -> Result<(), String>
```

- **Without settings the job is the same as today, byte for byte.**
- `job_start` adds `DENSITY` and `SPEED` only if they are set.
- **The shift** is done by wlabels and not by the printer: `Bitmap::shifted(x, y)` on the picture as
  it lies on the roll, in whole dots. What leaves the label is lost. It works the same on every
  printer.
- A broken `printers.json` is an error that names the file. It is never overwritten.
- `write_safely` moves from the app into the library, so both use it.
- **Window:** a gear beside the printer in the print window opens **Settings of {printer}**
  (`تنظیمات {printer}`): darkness as a slider with **As in the printer** (`همان تنظیم چاپگر`), speed,
  and the shift to the right and down.

### State and log

- **State:** `lpstat -l -p <printer>` with `LC_ALL=C`: `idle`, `now printing`, `disabled`, and the words
  behind `Alerts:`. `media-empty` becomes "No paper", `door-open` "Open", every other word that is not
  known is shown as it is. It is asked when the print window opens and every 5 seconds while it is
  open.
- The state is a hint and never blocks a print: CUPS can keep an old `media-empty`. The text says
  **The print system reports: …** (`سیستم چاپ می‌گوید: …`).
- **Log:** `log.csv` in the data folder (`~/.local/share/wlabels/`), one line per job: time, printer,
  label file, number of labels, rows. No values from the list. A list with serial numbers adds the
  first and the last one. The line is written after `lp` has taken the job. If the log cannot be
  written, the print counts as done and the window says so.
- **Window:** a button **Printed so far** (`چاپ‌شده‌ها`) in the print window shows the last 100 lines.

## Design of part 2

### PDF and PNG

- **They are targets like a printer.** The select in the print window ends with **PDF file…**
  (`فایل PDF…`) and **Pictures (PNG)…** (`تصویر (PNG)…`). Rows, copies, order and colours work as for a
  print, also "one red row stops everything".
- **PDF:** one page for each label, exactly as big as the label, as it is read (not turned for the
  roll). The page holds the picture of the label with 1 bit per dot, so it is what would be printed.
  Library: `pdf-writer` 0.16 (MIT or Apache-2.0) with `flate2` for making it small. Equal pages share
  one picture.
- **PNG:** `Bitmap::to_png`, one file per label. One label: the user chooses the file. More: the
  user chooses a folder, and the files are called `label-0001.png` and so on; if one of them exists
  already, nothing is written. Copies are left out.
- `src/export.rs` (new): `to_pdf(pages: &[&Bitmap], width_mm, height_mm) -> Result<Vec<u8>, String>`.
- The command: `wlabels preview label.json file.pdf` works as with `.png`.

### Side by side

- New field `across` of `Label`: `{ "count": 2, "gap_mm": 3 }`, not set by default. `width_mm` and
  `height_mm` stay those of one label. All of them together must not be wider than 108 mm.
- `src/strips.rs` (new):

  ```rust
  /// The labels side by side in one step of the roll, and how often it is printed.
  pub struct Strip { pub rows: Vec<Option<usize>>, pub copies: u32 }
  pub fn strips(labels: &[(usize, u32)], across: usize) -> Vec<Strip>
  ```

  The labels are put into a row in the order of the print, cut after every `count`, and equal strips
  behind each other become one with more copies. Row 7 five times on two lanes: `[7, 7]` x 2, then
  `[7, empty]` x 1.
- The job has one bitmap for each strip: the labels next to each other as they lie on the roll. The
  first label is on the left as it comes out of the printer. `SIZE` is the size of the strip.
- **Window:** **Side by side** (`کنار هم`) and the gap between them in the settings of the label. The
  canvas shows the neighbours as grey labels, as it shows those before and after today
  (`Canvas.svelte`, `neighbours`). The print window says how many labels and how many steps of the
  roll are used.

## Design of part 3

New fields of `Label`:

| Field | Values | Default |
|---|---|---|
| `shape` | `rectangle`, `ellipse` | `rectangle` |
| `hole_mm` | the hole in the middle, for a CD | 0 |
| `media` | `gap`, `mark`, `continuous` | `gap` |
| `mark_mm` | the height of the black mark | 3 |
| `fit_height` | only for `continuous`: the label ends 2 mm below its last black dot | `false` |

- **Round:** the canvas shows the label with this shape. Dots outside it, or in the hole, are not
  printed: `Painter::paint` makes them white at the end. An object whose black dots lie outside gives
  a new yellow `Problem::Outside { object }`: `{name} is partly outside the label`
  (`بخشی از {name} بیرون از برچسب است`).
- `job_start`: `gap` as today; `mark` sends `BLINE {mark_mm} mm, 0 mm` instead of `GAP`; `continuous`
  sends `GAP 0 mm, 0 mm`.
- `gap_mm` has no meaning for the other two, and its field is not shown for them.
- `fit_height`: `Painter::paint` cuts the bitmap. Labels of one job can then have different heights, so
  `SIZE` stands before each label whose height is another one than before.
- The side-by-side labels of part 2 work with all of these.

## Design of part 4

### Any resolution

- `Bitmap` knows its dots per inch: `Bitmap::new(width, height, dpi)`, with `dots(mm)` in place of the
  function `mm_to_dots`. Every drawing gets a bitmap, so nothing else has to be passed on. `Painter::new`
  and `draw_object` get the `dpi`.
- `SMALLEST_MODULE_DOTS` stays 2 for 203 and 300 dpi, and is 3 for 600, because thinner bars cannot be
  read.
- **The window draws with the dots of the chosen printer.** Else a barcode could fit on the screen and
  not on paper. `DOTS_PER_MM` (`label.ts:10`) becomes a value of `view.svelte.ts` that follows the
  settings of the last used printer. Changing the printer in the print window checks all rows again.
- At 300 dpi every picture is the same as before.

### Kinds of printers

- `PrinterSettings` gets `language`: `tspl` (the default), `zpl` or `system`, and `dpi`: 203, 300 (the
  default) or 600.
- One new file, `src/job.rs`, with an `enum Language` and a `match` (no trait):
  `job(label, strips, settings) -> Vec<u8>`, and `send` with the right `lp` options.
- **ZPL** (`src/zpl.rs`): the commands of the table above. Darkness 0 to 15 becomes 0 to 30. The bitmap
  is the one of TSPL, with the bits the other way round if 1 is black there.
- **ZPL is marked as "not tested on a real printer"** in the window and the README until somebody has
  tried it. Without a Zebra printer, a picture of the commands can be made with the offline library
  `zpl-forge` in the tests, or by hand on Labelary. Labelary is a website: ask the user first, and send
  only `examples/test-label.json`.
- **Normal printers** (`system`): the PDF of part 2 goes to `lp -d <printer> -o media=Custom.{w}x{h}mm
  -o print-scaling=none`, without `-o raw`. Darkness and speed are then up to the driver and not shown.
- **A wrong language wastes paper:** a printer that does not know TSPL prints the commands as text, page
  after page. So a printer that has no settings yet is asked about once in the print window: **What kind
  of printer is this?** (`این چه نوع چاپگری است؟`), with a proposal from its name and `lpstat -v` (`4BARCODE`, `TSC`,
  `Xprinter` → TSPL; `Zebra`, `ZDesigner` → ZPL; else a normal printer). The printer that was used last
  before this version counts as TSPL and is not asked about.

## Design of part 5

- New field `sheet` of `Label`, not set by default:

  ```json
  "sheet": { "width_mm": 210, "height_mm": 297, "columns": 3, "rows": 8,
             "left_mm": 7, "top_mm": 13, "step_x_mm": 66, "step_y_mm": 34 }
  ```

  `step` is the distance from the left (top) edge of one label to that of the next. All labels must lie
  on the page. With a `sheet`, a label may be as big as the page, not only 108 mm wide.
- A label with a sheet is printed only on a normal printer or into a PDF. The roll settings (`gap_mm`,
  `across`, `media`) are not used.
- `to_pdf` gets pages with several pictures, each at its place. The bitmaps have 600 dpi for a normal
  printer.
- **In the print window:** a small picture of the first sheet. A click on a label says where to begin
  (**First label**, `اولین برچسب`), for a sheet that was used in part. Switches: **Outlines** (`دور برچسب‌ها`), **Crop marks**
  (`علامت‌های برش`), **Mirrored** (`قرینه`, for transfer paper: the whole page is mirrored). They are choices of one
  print and are not saved.
- **Sheets that are known:** gLabels has a big collection of label sizes. Its files are part of a program
  under GPL-3.0; check the licence of the template files before any of them is copied. Take only the
  common A4 and Letter sheets, about 50, into `ui/src/lib/sheets.ts`. The place to choose them is the
  window for new labels of [Templates](templates-and-platform.md), or, if that is not built yet, a
  select in the settings of the label.

## Tasks

**Part 1**

1. Core: `src/settings.rs`, `shifted`, `DENSITY` and `SPEED`.
2. App: reading and writing the settings, the state, the log.
3. Window: settings of the printer, state, log.
4. Tests: the fake `lpstat` knows `-l -p`; the tests use their own settings folder
   (`XDG_CONFIG_HOME`, `XDG_DATA_HOME`), never the one of the user.

**Part 2**

1. Core: `src/export.rs`, PDF.
2. Core: `src/strips.rs` and the wide bitmap.
3. App: `print_labels` uses strips; the new targets.
4. Window: targets, side by side, canvas.

**Part 3**

1. Core: shapes, `Problem::Outside`, media, `fit_height`.
2. Window: settings, canvas, the new yellow reason.

**Part 4**

1. Core: the resolution in `Bitmap`, with all pictures at 300 dpi unchanged.
2. Core: `src/job.rs`, ZPL, normal printers.
3. Window: the resolution of the canvas, the question about the kind of printer.

**Part 5**

1. Core: `sheet`, its checks, pages with several labels, marks and outlines.
2. Window: the picture of the sheet, the choices, the known sheets.

## Checks

Part 1:

1. `test` Without settings, the job of `examples/test-label.json` is the same as before, byte for byte.
2. `test` Darkness 10 and speed 3 add exactly `DENSITY 10` and `SPEED 3` before `CLS`.
3. `test` A shift of 1 mm to the right moves every dot by 12 dots on the roll, also for a label that
   is turned by 90 degrees; nothing comes in again on the left.
4. `test` A broken `printers.json` stops the print and is unchanged afterwards.
5. `browser` The settings are there again after closing the app, for each printer its own.
6. `browser` The fake `lpstat` says `media-empty`: the window shows it, and the print still works.
7. `browser` After two prints the log has two lines; a failed print has none.

Part 2:

8. `test` A PDF of 3 rows has 3 pages of 101 x 63.5 mm. Turned into a picture at 300 dpi (`pdftoppm`,
   add `poppler-utils` to `flake.nix`), it has the dots of the preview.
9. `test` `strips` for (7, 5) on 2 lanes, for (1, 1) (2, 1) (3, 1) on 2 lanes, and for one lane, where
   the job is the same as before.
10. `test` Two labels of 50 mm with a gap of 3 give `SIZE 103.0 mm`, and three are refused.
11. `browser` Save 3 rows as PNG into a folder: 3 files. Once more: an error, and nothing is
    overwritten.

Part 3:

12. `test` A black rectangle over a round label is a black ellipse in the job; with a hole of 15 mm the
    middle is white.
13. `test` `BLINE 3 mm, 0 mm` and `GAP 0 mm, 0 mm` stand in the jobs of `mark` and `continuous`.
14. `test` `fit_height` with a text of one line and one of five lines gives two different `SIZE`.
15. `browser` An object in the corner of a round label is yellow in the print window.

Part 4:

16. `test` All pictures of the tests at 300 dpi are unchanged.
17. `test` `zbarimg` reads Code 128, EAN-13 and QR from pictures with 203 and 600 dpi.
18. `test` The dots of the ZPL job, read back from its hexadecimal digits, are those of the preview.
19. `browser` An EAN-13 that is wide enough for 300 dpi and not for 203 becomes red when the 203 dpi
    printer is chosen.
20. `browser` A new printer is asked about once. Until then nothing is sent.

Part 5:

21. `test` On the A4 sheet above, label 1 lies at 7 and 13 mm, label 5 at 73 and 47 mm.
22. `test` 30 labels from the 5th place on: 2 pages, the first 4 places are empty.
23. `browser` Mirrored: the whole page is mirrored, and the first label stands at the right.

**With the real printer** (ask first, 1 label each): darkness and speed in part 1, and the position after
a shift of 2 mm.

## Known limits

- No answer comes back from the printer, only what the print system knows.
- The cutter is not used, and nothing is printed on both sides or in colours.
- A PDF holds pictures: its text cannot be selected.
- Rolls wider than 108 mm are not possible.

## Open questions

1. Part 1: is the log wanted for every print (recommended), or only when it is switched on?
2. Part 3: does the user have rolls with black marks or without gaps, so that they can be tried?
3. Part 4: is there a Zebra printer, or one with 203 or 600 dpi, to try it on? Without one, this part is
   marked as not tested.
