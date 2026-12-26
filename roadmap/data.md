# Data

More dates and times, conditions, values of your own, questions before printing, and
serial numbers that go on where they stopped.

Read [the rules for every part](README.md#rules-for-every-part) first.

| Part | What | Type this |
|---|---|---|
| 1 | Time and dates, conditions | `/agent-team Build part 1 of roadmap/data.md, 2 review rounds` |
| 2 | Own values, and values that are asked before printing | `/agent-team Build part 2 of roadmap/data.md, 2 review rounds` |
| 3 | Serial numbers | `/agent-team Build part 3 of roadmap/data.md, 2 review rounds` |

Build them in this order.

## Features

- **The time** (`{now}`), and more ways to write a date, Persian and Gregorian
- **Conditions in formulas:** `if({stock} > 0, "in stock", "sold out")`
- **Objects that are shown only when a condition is true**
- **Own values without a list:** write the name of the shop once, use it in many places
- **Ask before printing:** type or scan the values when you print, one label after the other
- **Serial numbers** that go on from the last printed one

## What is there today

- A label has `columns` (`src/label.rs:36`): how a column is shown, and its formula. Without
  a list, a column exists only if it has a formula.
- `columns::calculate(table, columns, today) -> Values` (`src/columns.rs:60`): first the
  columns of the list, then the calculated ones by their names, then `today`. A formula can
  use only the columns before it.
- `src/formula.rs` calculates while it reads. It knows `+ - * / &`, `round` and `months`, no
  comparison.
- `src/dates.rs`: a `Day` is one number; `show_day` (107) writes it in three styles.
- `Painter` and `Problem` (`src/painter.rs`), `print_labels` (`app/src/commands.rs:189`) with
  the rows and their copies.
- Window: `ColumnDialog.svelte` for one column, `list.svelte.ts` with the values,
  `PrintDialog.svelte`, `backend.today()` (`backend.ts:74`).

## Design of part 1

### Time and dates

- **`{now}`** is a new built-in column behind `today`: date and time of the computer. Its
  plain value is `2026-12-26 14:05`, on the label it is `۱۴:۰۵`. A list with a column `now` wins,
  as for `today`.
- `calculate` gets `now` instead of `today`, as `2026-12-26 14:05`. The window sends it from
  `backend.ts`.
- **When the clock is read:** when the label is opened, after every change, and again when the
  print window opens (`list.refresh`, `list.svelte.ts:166`). All labels of one print have the same
  time. While nobody does anything, the time on the screen stands still.
- **A pattern for dates and times.** New field `pattern` of `Column`, empty by default. It says
  how a date is written, `style` says which calendar:

  | Part | Persian | Gregorian |
  |---|---|---|
  | `yyyy`, `yy` | ۱۴۰۵, ۰۵ | 2026, 26 |
  | `mmmm`, `mm`, `m` | دی, ۱۰, ۱۰ | December, 12, 12 |
  | `dd`, `d` | ۰۵, ۵ | 26, 26 |
  | `dddd` | شنبه | Saturday |
  | `hh`, `nn`, `ss` | ۱۴, ۰۵, ۰۹ | 14, 05, 09 |

  Minutes are `nn`, because `mm` is the month. Letters of other words stand in quotes:
  `"exp" yyyy/mm`. Every other sign stays as it is.
- `show_day` with a style stays, so old labels do not change. `{now}` without a pattern is
  `hh:nn` in the digits of its calendar.
- A date in a list keeps its time if it has one (`2026-12-26 14:05`), for `hh` and `nn`. Without
  one they are 00.
- **Window:** in `ColumnDialog.svelte` the style is a select with ready examples of today's date,
  in both calendars, and **Own pattern…** (`الگوی دلخواه…`) at the end, which shows a field and
  one line of help.

### Conditions

- **Comparing:** `= <> < > <= >=` as in Excel, weaker than `&`. Two numbers are compared as
  numbers, two dates as dates, everything else as text without spaces at the ends and with the
  same digits. Persian digits count as digits.
- **New functions:** `if(condition, then, else)`, `and(a, b, …)`, `or(a, b, …)`, `not(a)`,
  `empty({column})`.
- `Value` gets `Truth(bool)`. A column whose formula ends in one is an error: `gives yes or no. Put
  it into if(…)`.
- **Only the chosen side of `if` is calculated:** `if({n} = 0, 0, {total} / {n})` must not
  divide by 0. So a formula is first read into a small tree (`enum Node`) and then calculated.
  That also reads it once for all rows instead of once for each. All messages of today stay the
  same, word for word.
- An empty cell in a comparison with a number is an error, as in calculating today, except for
  `empty(…)`.

### Objects with a condition

- New field `show_if: String` of `Area`, empty by default: a condition such as `{stock} > 0`.
- `fill::is_shown(object, names, cells) -> Result<bool, String>` uses the same formulas. The
  painter asks it first. An object that is not shown is not drawn, not checked and overlaps
  nothing. A wrong condition is red: `has a wrong condition: …`.
- `Object::content` and `drawnWith` do not see `show_if`, so `needs_values` and `drawnWith` must
  add its names.
- **Window:** a field **Show only if** (`فقط نمایش بده اگر`) at the end of the settings of every
  object, with the buttons for columns. For a row where the object is not shown, the canvas shows
  only its thin dashed box, so it can still be selected; the pictures in the print window do not
  show it. `draw_object` answers with an empty picture for it.

## Design of part 2

### Own values

- New field `value` of `Column` (`Option<String>`): a value that is the same for every row. It
  exists without a list. A column has a `value` or a `formula`, not both, and a list with a column
  of that name wins.
- Order of the columns: the list, then own values, then calculated ones, then `today` and `now`. So
  a formula can use every own value.
- `needs_values` is true for it, as for a formula.
- **Window:** the dialog for a new column asks first what it is: **Column of the list**
  (`ستون لیست`), **Own value** (`مقدار ثابت`) or **Calculated** (`محاسبه‌شده`). Without a list there
  are only the last two. The button for it stands under the fields of a text or barcode, where
  columns are inserted (`InsertColumns.svelte`), as **New value…** (`مقدار جدید…`).

### Ask before printing

- New field `ask: bool` of `Column`, only with `value`. Switch **Ask before printing** (`پیش از چاپ
  پرسیده شود`). The `value` is then what stands in the field at first.
- The print window shows one field for each asked value, in the order of their names. What is typed
  there counts for the next print and is remembered until another label is opened. It is not
  written into the label, so the label does not become unsaved.
- The typed values are put in before the calculation: `calculate` gets the columns with the
  changed `value`. Then everything goes on as usual, also colours and pictures.
- **One label after the other:** a switch **Print at once with Enter** (`با Enter همان لحظه چاپ شود`)
  in the print window, off at first every time. With it, Enter in the last field prints, the
  window stays open, the fields go back to their first values, and the first field has the cursor
  again. A scanner ends with Enter, so scanning prints one label each time. A line shows how many
  were sent.
- **With a list, a scan can find the row.** A choice **Find the row by** (`پیدا کردن ردیف با`) with
  the columns of the list shows one field. What is typed or scanned there chooses the row whose
  value is the same (without spaces, any digits). No row or more than one gives a message and
  prints nothing.
- While one label is being printed, Enter does nothing (`files.busy`), so a fast scanner cannot
  mix two labels. The next scan is not kept: the message **Still printing** stays until it is done.

## Design of part 3

```json
"columns": { "serial": { "serial": { "next": 121, "step": 1, "digits": 6 } } }
```

- New field `serial` of `Column`: `next` (0 or more), `step` (not 0, the default is 1), `digits` (1
  to 15, the default is 1; zeros are put in front). `{serial}` then gives `000121`. Letters around it
  stand in the text: `SN-{serial}`. `persian_digits` works as for text.
- **Every label has its own number,** also every copy of the same row. They count in the order in
  which the labels come out of the printer.
- In the window, the label shows `next`.
- **Printing:** `print_labels` paints each label with its own number. Rows without a serial number
  stay as fast as today. `Painter::paint` gets the cells with the number in place. Formulas that use
  a serial number are not possible (`a formula cannot use a serial number`), because the values of
  a row are calculated before the print.
- **Going on from last time.** The numbers belong to the label, so `next` stands in the label file:
  1. A label with a serial number must be saved before it is printed. If it has no file yet, the
     window asks for one.
  2. Before the first byte goes to `lp`, the app reads the label file again, puts the new `next`
     into it and writes it with `write_safely`. Only this one number is changed; other unsaved changes
     stay unsaved. In the window, the new number is set in all undo steps, as
     `#setListFile` does it (`editor.svelte.ts:274`), so undo never brings an old number back.
  3. If the file has another `next` than the window, somebody else has printed. Nothing is printed:
     `The serial number was changed by another program. Open the label again.`
  4. If the file cannot be written, nothing is printed.
  5. If `lp` fails afterwards, the numbers are lost. A gap is better than a number that is used
     twice. The message says which numbers were not printed.
- **Printing some again:** the print window has the field **First number** (`شمارهٔ اول`), with `next`
  in it. A smaller number prints old ones again. Afterwards `next` is the higher one of the old
  `next` and the number after the last printed one (with a step below 0, the lower one).
- The print window says `Numbers 000121 to 000170`. The pictures show the first number of each row.
- With `next` at its end (more digits than `digits`), nothing is printed: `the serial number has
  more than 6 digits`.

## Messages

| English | Persian |
|---|---|
| `gives yes or no. Put it into if(…)` | `جواب آن بله یا خیر است. آن را داخل if(…) بگذارید` |
| `has a wrong condition: {error}.` | `شرط اشتباهی دارد: {error!}.` |
| `The serial number was changed by another program. Open the label again.` | `برنامهٔ دیگری شمارهٔ سریال را تغییر داده است. برچسب را دوباره باز کنید.` |
| `a formula cannot use a serial number` | `فرمول نمی‌تواند از شمارهٔ سریال استفاده کند` |
| `the serial number has more than {digits} digits` | `شمارهٔ سریال بیشتر از {digits#} رقم دارد` |
| `No row has {value} in {column}.` (window) | `هیچ ردیفی در {column} مقدار {value} ندارد.` |
| `{count} rows have {value} in {column}.` (window) | `{count#} ردیف در {column} مقدار {value} دارند.` |

## Tasks

**Part 1**

1. Core: the tree in `src/formula.rs`, with all tests of today still green, then comparisons and
   the new functions.
2. Core: patterns in `src/dates.rs`, `now` in `src/columns.rs`.
3. Core: `show_if` in `label.rs`, `fill.rs` and `painter.rs`.
4. App and window: `now`, the select for the style, the field **Show only if**.
5. Texts, documents, `examples/products.json`.

**Part 2**

1. Core: `value` and `ask`, the order of the columns.
2. Window: the dialog for a column.
3. Window: the fields in the print window, and Enter.
4. Window: finding a row by a scan.
5. Texts and documents.

**Part 3**

1. Core: `serial`, its checks and its text.
2. App: writing the number, then printing.
3. Window: the settings, the first number, the summary.
4. Texts and documents.

## Checks

Part 1:

1. `test` All tests in `tests/core/columns.rs` pass without a change.
2. `test` `if({n} = 0, 0, 10 / {n})` gives 0 for 0 and 5 for 2. `if({a} > {b}, 1, 2)` with `۱۰` and
   `9` gives 1. `if({name} = "tea", …)` with ` tea ` is true.
3. `test` 50 `if` inside each other work or give `the formula has too many brackets`; nothing
   crashes.
4. `test` The day 2026-12-26 with the pattern `dddd d mmmm yyyy` is `شنبه ۵ دی ۱۴۰۵` and
   `Saturday 26 December 2026`.
5. `test` An object with `{stock} > 0` is missing on the label with stock 0, and its wrong EAN-13
   does not stop the print there. With stock `x` it is red.
6. `browser` Page Down to a row where the object is not shown leaves its dashed box, which can be
   selected.
7. `browser` The print window shows the time at which it was opened.

Part 2:

8. `test` An own value `shop` can be used in the formula `{shop} & "!"`, whatever its name is.
9. `browser` Two asked values, typed and printed: the job has them. The label is not unsaved, and the
   print window opens again with the typed ones.
10. `browser` With **Print at once with Enter**, three scans send three jobs to the fake `lp`, each
    with its own value, and the cursor is back in the first field each time.
11. `browser` A scan that fits no row, or two, prints nothing and says so.

Part 3:

12. `test` 2 rows with 3 copies each, from 121: the labels have the numbers 121 to 126 in the order
    of the print, for "1 1 2 2" and for "1 2 1 2".
13. `browser` After the print the file has `next` 127, and the unsaved move of an object is still
    unsaved and not in the file.
14. `browser` With a failing fake `lp`, the file has 127 as well, and the message names 121 to 126.
15. `browser` The file is changed to 200 by hand while the label is open: nothing is printed.
16. `browser` A folder without the right to write: nothing is printed.
17. `browser` First number 121 again, 2 labels: `next` stays 127.
18. `browser` Undo after a print does not bring 121 back.
19. `test` 9999 labels with serial numbers: note the time and the memory. One label of 100 x 60 mm
    is about 105 kB in the job, so the whole job is about 1 GB. If that is too much, the job is sent
    in parts of 500 labels, all checked before the first one.

## Known limits

- No online lists, no scales, no camera, no JavaScript: not wanted for now.
- Serial numbers have only digits, and do not start again every day.
- Two people who print from the same file on a network drive at the very same moment could get the
  same number.
- The `wlabels` command gets own values, asked values and serial numbers with
  [Templates, part 2](templates-and-platform.md).

## Open questions

1. Part 1: should the pattern be written in small letters with `nn` for minutes (`yyyy/mm/dd hh:nn`,
   recommended, as nobody has to know the difference of `mm` and `MM`), or as in many programs
   (`yyyy/MM/dd HH:mm`)?
2. Part 2: are typed values forgotten when the label is closed (recommended), or kept in the file?
3. Part 3: a gap in the numbers after a failed print is planned, never a number used twice. Is that
   right for you?
