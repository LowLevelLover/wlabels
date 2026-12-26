# Templates, the command, Windows and Mac

Label sizes and ready designs to start from, lists in the `wlabels` command, and
wlabels on Windows and macOS.

Read [the rules for every part](README.md#rules-for-every-part) first.

| Part | What | Type this |
|---|---|---|
| 1 | Label sizes and ready-made designs | `/agent-team Build part 1 of roadmap/templates-and-platform.md, 1 review round` |
| 2 | Lists in the command | `/agent-team Build part 2 of roadmap/templates-and-platform.md, 2 review rounds` |
| 3 | Windows and macOS | `/agent-team Build part 3 of roadmap/templates-and-platform.md, 2 review rounds` |

## Features

- **Label sizes:** the common ones, and your own with a name
- **Ready-made designs:** price tag, shop shelf, address, food with expiry date, asset tag …
  and your own designs
- **The `wlabels` command** prints lists, formulas and dates, and takes values from the command line
- **Windows and macOS**

## What is there today

- A new label is always 100 x 60 mm with a gap of 2 mm (`emptyLabel`, `ui/src/lib/label.ts:109`), and
  `files.newLabel` (`files.svelte.ts:60`) makes it at once.
- `examples/` has four files. They are not part of the app.
- `src/main.rs`: `wlabels preview <label.json> <picture.png>` and `wlabels print <label.json>
  <printer> <copies>`. Labels with values are refused (`needs_values`, line 65).
- `src/list.rs`, `src/columns.rs` and `src/painter.rs` already do everything that a list needs; only
  the app uses them.
- The release is built for Linux only (`.github/workflows/release.yml`).
- The tests of the window drive the real app in `cage` with WebKitWebDriver. Both exist only on Linux.

## Design of part 1

### Window for a new label

**New** (Ctrl+N) opens a dialog, after the question about unsaved changes. Enter at once takes the last
used size, so it is as fast as today.

- On the left: **My sizes** (`اندازه‌های من`), **Common sizes** (`اندازه‌های رایج`), and fields for width, height and gap.
- On the right: the designs as small pictures, first **Empty** (`خالی`).

### Sizes

- `ui/src/lib/sizes.ts`: `COMMON: { width_mm, height_mm, gap_mm }[]`, taken from the driver of the
  4B-3044TH: 100 x 150, 100 x 100, 100 x 75, 100 x 60, 100 x 50, 100 x 25, 76 x 76, 76 x 50, 76 x 25,
  60 x 139 … (all of them: `lpoptions -p 4B-3044TH -l`), and 50 x 30, 40 x 30, 40 x 20, 30 x 20.
- **My sizes** have a name: **Save this size…** (`ذخیرهٔ این اندازه…`) in the settings of the label. They are kept in
  `localStorage` under `sizes`, with `width_mm`, `height_mm`, `gap_mm`, `rotation`, and, if they are
  built, `shape`, `across`, `media` and `sheet`.
- Real rolls are often not what their name says: the "100 x 60" roll of the user measures 101 x 63.5 mm.
  So the dialog says **Measure your label: the name on the box is often not exact**
  (`برچسب خود را اندازه بگیرید: عدد روی جعبه همیشه دقیق نیست`).

### Designs

- `designs/*.json` in the project, built into the app with `include_str!`. The command `designs()` gives
  their names, and their pictures are drawn by the core like every label.
- A design is a normal label file. It opens as a new label without a file name, so it is never
  overwritten.
- First ones, each in Persian and English: price tag, shelf label with EAN-13, food with weight, price,
  production and expiry date (with `examples/products.csv` as the model), address label, asset tag with
  QR code, box label with big text. Only the built-in font and pictures of our own.
- **My designs:** **Save as design…** (`ذخیره به‌عنوان طرح…`) in the menu of **Save as** writes the label into the data
  folder (`~/.local/share/wlabels/designs/`). A design can be deleted in the dialog, after a question.
- A design with a list keeps the path of the list only as a full path, as every label file outside the
  folder of its list.
- Opening a design that is made for another size keeps its own size. A choice to fit it to the chosen
  size is not planned.

## Design of part 2

```
wlabels preview <label.json> <picture.png>  [--row N] [--set name=value]...
wlabels print   <label.json> <printer> <copies> [--rows 1-5,8] [--set name=value]... [--dry-run]
wlabels printers
```

- **The old commands stay as they are.** A label without values gives the same bytes as before.
- `preview` draws row 1, or the row of `--row`.
- `print` prints all rows, or those of `--rows` (as in the window: `1-5, 8`). `<copies>` is the number for
  each row, or the name of the column that holds the number.
- `--set price=1200` gives a value to an own value, an asked value, or a column of the list in every row.
  Without a list, it also fills a `{name}` that has no value. An unknown name is an error.
- `--dry-run` checks everything and says how many labels would be printed, without printing.
- **The rules of the window hold here too:**
  - One red row stops everything: `Row 3: Object 2 (ean13) needs 13 digits.` Nothing is sent.
  - Yellow rows print, and each reason goes to the error output.
  - At most 9999 labels.
  - Asked values without `--set` take their first value. Serial numbers go on in the label file as in
    [Data, part 3](data.md).
- **One way to print for both programs.** `print_labels` in the app has the logic today. It moves into
  the library as `src/order.rs`: `print_job(label, values, wanted, fonts) -> Result<Vec<u8>, String>`,
  with `MOST_LABELS`. `Label::open(path)` with the path of the list and `save` move as well, from
  `open_label` and `save_label`.
- `typed_rows` in Rust does what `typedRows` does in `ui/src/lib/print-order.ts:33`. Both get the same
  table of test cases, from one JSON file in `tests/data/`.
- **Today's date:** the standard library does not know the local time. Take `jiff` 1 (MIT or Unlicense) for it.
- The arguments are read by hand, about 40 lines, no library.
- Exit code 0 for printed, 1 for every error, as today.

## Design of part 3

### The code

| Place | Today | Then |
|---|---|---|
| `src/printer.rs` | `lp`, `lpstat` | macOS has the same programs. Windows: `src/printer_windows.rs` with the `windows` crate (0.62, already in `Cargo.lock` through Tauri): `EnumPrintersW` for the names, then `OpenPrinterW`, `StartDocPrinterW` with the data type `RAW`, `StartPagePrinter`, `WritePrinter`, `EndDocPrinter`. |
| `ui/src/lib/keys.ts:36` | `event.ctrlKey` | On macOS `event.metaKey`; the button texts say `⌘` there |
| `TopBar.svelte:31` | the file name behind the last `/` | also behind `\` |
| `messages-persian.ts:48` | `No such file or directory (os error 2)` | Windows has other sentences. Take the message from `ErrorKind` in one function of the core, so it is the same everywhere |
| `app/src/main.rs` | | `#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]`, else a black window opens as well |
| `app/tauri.conf.json` | PNG icons | also `icon.ico` and `icon.icns` (`cargo tauri icon`) |

- Paths in label files are written with `/` on every system, so that a folder with a label and its list
  can be moved between them. Reading takes both.
- Fonts: `load_system_fonts` works on all three. The label with the built-in font must have the same
  dots everywhere.

### The release

`.github/workflows/release.yml` gets one job per system, and a last job that makes the release from their
files:

| Runner | Result |
|---|---|
| `ubuntu-22.04` | `wlabels-linux-x86_64.tar.gz`, as today |
| `windows-latest` | `wlabels-windows-setup.exe` (NSIS), and a ZIP with `wlabels.exe` |
| `macos-latest` | `wlabels-macos-arm64.dmg` and `wlabels-macos-x86_64.dmg` (target `x86_64-apple-darwin`), with the command inside |

- The other two run `cargo test` as well. The tests that need `zbarimg` or the fake `lp` (shell scripts)
  are left out on Windows. The tests of the window stay on Linux.
- **The programs are not signed.** What the Tauri documents say about that:
  - Windows shows a SmartScreen warning for a downloaded program that is not signed. The user can go on.
    With Smart App Control on Windows 11, it cannot be started at all.
  - macOS needs at least an "ad-hoc" signature on Apple Silicon: `"signingIdentity": "-"`. The user still
    has to allow the app in **Privacy & Security**. A real signature needs an Apple account for 99 $ a
    year.
  - The README explains both, with the steps to open the program.
- Windows gets WebView2 from its installer if it is missing (the default of Tauri).

### How it is tested without the machines

- The builds and `cargo test` run on GitHub. To see them, the workflow must run on GitHub, so changes have
  to be pushed: **ask the user before every push and every tag.** Add `workflow_dispatch`, so that it can
  run without a release.
- Printing on Windows can be tried with the printer "Microsoft Print to PDF" only as far as the names go; it
  does not take raw data. So a person has to print one label on Windows, and one on a Mac, before the README
  says that it works. Until then it says "not tested with a printer".

## Tasks

**Part 1**

1. App and core: `designs()`, saving and deleting own designs.
2. The design files.
3. Window: the dialog, sizes, the menus.
4. Texts, documents.

**Part 2**

1. Core: `Label::open` and `save`, `src/order.rs`; the app uses them, and all its tests stay green.
2. Core: `typed_rows`.
3. The command: arguments, rows, values, messages.
4. README: the section "The command".

**Part 3**

1. Core: printing on Windows, messages, paths.
2. Window: keys and paths.
3. The workflow, icons and settings of the bundles.
4. README in both languages: download and first start on each system.

## Checks

Part 1:

1. `browser` Ctrl+N, Enter: an empty label in the last used size.
2. `browser` An own size with the name `رول مغازه` is there after closing the app, and can be deleted.
3. `test` Every design passes `check`, has no broken object, and is drawn.
4. `browser` A design opens as "Untitled". Ctrl+S asks for a file name and does not change the design.
5. `browser` The tests of today that press **New** still work with the dialog in between.

Part 2:

6. `test` `wlabels print examples/test-label.json X 1` sends the same bytes as before.
7. `test` `wlabels print examples/products.json X 1` sends the same bytes as the window for all rows on the
   same day.
8. `test` `--rows 2`, `--rows 1-2`, `--rows 9`, `--rows x`: two prints and two errors.
9. `test` A row with a wrong EAN-13: exit code 1, the row is named, `lp` was not started.
10. `test` `--set price=1200` changes every row, `--set wrong=1` is an error, and `--set "name=a=b"` gives `a=b`.
11. `test` `<copies>` as `copies` takes the numbers from the column; a cell with `x` is an error that names the
    row.
12. `test` `--dry-run` says the number and does not start `lp`.

Part 3:

13. `test` On all three systems the preview of `examples/all-objects.json` has the same dots, compared by a
    checksum in the workflow.
14. `test` The workflow gives a file for each system, and `wlabels preview` runs from each of them.
15. `test` A label that was saved with `\` in the path of its list opens on Linux.
16. By a person: start, open, save, print one label, on Windows and on a Mac.

## Known limits

- No printing through the network from other programs, no folder that is watched, no design by AI, no other
  languages: not wanted for now.
- Designs do not adapt to another label size.
- No updates by itself: a new version is downloaded by hand.

## Open questions

1. Part 1: which designs are the most useful? Recommended: the six above.
2. Part 3: is a signature wanted? It costs money each year. Recommended: first without.
3. Part 3: who can try it on Windows and on a Mac with a label printer?
