# Text

Italic, underline, line spacing, white on black, several styles in one text, symbols,
and text with effects or around a shape.

Read [the rules for every part](README.md#rules-for-every-part) first.

| Part | What | Type this |
|---|---|---|
| 1 | Italic, underline, line spacing, line breaks, white on black | `/agent-team Build part 1 of roadmap/text.md, 1 review round` |
| 2 | Lines without a value, symbols | `/agent-team Build part 2 of roadmap/text.md, 1 review round` |
| 3 | Several styles in one text | `/agent-team Build part 3 of roadmap/text.md, 2 review rounds` |
| 4 | Effects, and text around shapes | `/agent-team Build part 4 of roadmap/text.md, 1 review round` |

Part 1 needs the white that covers of [Editing, part 1](editing.md). Part 2 needs the
SVG pictures of [Shapes and pictures, part 1](shapes-and-pictures.md).

## Features

- **Italic** and **underline**
- **Line spacing,** and how lines break: at words, anywhere, or only where you press
  Enter
- **White on black,** and a white background
- **Several styles in one text:** bold, italic, underline, size and font for some of the
  letters
- **Lines without a value** are left out
- **A library of symbols**
- **Text effects:** slant, stretch, inflate, fade
- **Text around shapes:** in an arc or a circle

## What is there today

- `src/text.rs`: `font_attrs` (91) finds the font, `fit_text` (114) makes the text smaller
  by 5% until it fits, down to 4 pt, `lay_out` (140) breaks the lines with `Wrap::Word`,
  `draw_text` (48) draws the letters.
- Constants: `LINE_HEIGHT` 1.6 and `SIDE_SPACE` 0.1 times the font size. Dastkhat needs
  them: its letters and accents are 1.56 times the font size high.
- `keep_numbers_in_order` (`src/numbers.rs:134`) puts invisible characters into the text.
- `Text` (`src/label.rs:133`) has one font, one size and one weight.
- `src/fill.rs:48` `fill_text` puts the values in.
- Dastkhat has a regular and a bold font, no italic one.
- `cosmic-text` 0.19 already has what is needed: `Attrs::underline`, a slanted letter for
  fonts without italic (`CacheKeyFlags::FAKE_ITALIC`, 14 degrees), `render_decoration` for
  the line under a text, `set_rich_text` for several styles, and `Wrap::{None, Word,
  Glyph}`.

## Design of part 1

New fields of `Text`, all left out when they have their default:

| Field | Values | Default |
|---|---|---|
| `italic` | `true`, `false` | `false` |
| `underline` | `true`, `false` | `false` |
| `line_spacing` | 0.5 to 3: how far the lines are apart, 1 is as today | 1 |
| `wrap` | `words`, `letters`, `none` | `words` |
| `background` | `none`, `black`, `white` | `none` |

- **Italic:** `font_attrs` asks for the italic font of the family. If there is none, the
  letters of the regular one are slanted: `cosmic-text` does that by itself when
  `Attrs::style` is `Italic` and the font is not (`override_fake_italic` in its `shape.rs`). Make sure that it does
  not take another family instead. The slant goes to the right, also for Persian, as in
  other programs. The letters reach further to the
  side, so `SIDE_SPACE` is 0.35 for slanted ones.
- **Underline:** `render_decoration` with a small `Renderer` that calls
  `bitmap.fill_black`. It works out the place and the thickness from the font.
- **Line spacing:** the line height is `size * LINE_HEIGHT * line_spacing`. Under 1, the
  first and last line would lose their accents at the edge of the box. So the height of the
  text is that of the lines plus what one line of today needs more, half of it above and
  half below.
- **Line breaks:** `letters` is `Wrap::Glyph`, `none` is `Wrap::None`. With `none`, a long
  line makes the whole text smaller.
- **Background:** the whole box is hidden and white (`Bitmap::hide`). For `black` the
  finished picture is then turned around: `coverage` becomes `255 - coverage`. A text
  without any words is still a black box.
- Overlaps: a black box counts as black everywhere. So a value in it that lies on a line is
  reported, as it should be.

**Window** (`TextSettings.svelte`): **Italic** and **Underline** as two buttons beside the
weight. Below the alignment: **Line spacing**, **Line breaks**, **Background**.

| Key | English | Persian |
|---|---|---|
| `settings.italic` | Italic | کج |
| `settings.underline` | Underline | زیرخط |
| `settings.lineSpacing` | Line spacing | فاصلهٔ خط‌ها |
| `settings.wrap` | Line breaks | شکستن خط |
| `settings.wrapWords`, `wrapLetters`, `wrapNone` | At words, Anywhere, Only with Enter | بین کلمه‌ها، هر جا، فقط با Enter |
| `settings.background` | Background | زمینه |
| `settings.backgroundNone`, `backgroundBlack`, `backgroundWhite` | None, Black, White | ندارد، سیاه، سفید |

## Design of part 2

### Lines without a value

- New field `skip_empty_lines: bool`, default `false`. Switch **Leave out lines without a
  value** (`خط‌های بدون مقدار حذف شود`), shown only if the text has a `{value}`.
- A line is left out if it has at least one `{value}` and all its values are empty. So
  `Weight: {weight}` goes away as a whole. An empty line that was typed stays.
- This happens in `fill`, line by line, before the values are put in.
- With the switch on, an empty value in such a line is not yellow any more
  (`value_problems`, `src/painter.rs:167`): the user has asked for it.

### Symbols

- A symbol is a picture, not a letter. So it looks the same on every computer, and it is
  as big as its box. Choosing one adds an `image` object with the SVG file in it, 12 x 12
  mm, with a locked aspect ratio.
- `ui/src/lib/symbols/`: the SVG files and one `symbols.ts` with the name of each in both
  languages and its group. They are built into the window.
- **AddBar:** a button **Symbols** (`نمادها`) opens a dialog with a search field, the groups
  and the pictures. One click adds the symbol and closes the dialog.
- **Where they come from:** every file needs a licence that allows it, written down in
  `ui/src/lib/symbols/SOURCES.md`:
  - Lucide (ISC licence, already used for the buttons): phone, mail, pin, globe, recycling,
    umbrella, snowflake, flame, glass, arrows, thermometer, warning, lightning, leaf,
    truck, box, star, heart, check mark.
  - Transport marks (ISO 780: fragile, this way up, keep dry, do not stack …) and the
    hazard signs of the UN (GHS): from Wikimedia Commons, only files marked as public
    domain.
  - **Not** the washing symbols (in many countries a trademark of GINETEX) and no logos of
    companies.
- About 50 symbols are enough to start.

| Key | English | Persian |
|---|---|---|
| `symbols.title` | Symbols | نمادها |
| `symbols.search` | Search symbols | جستجوی نماد |
| `symbols.groups.contact` | Contact | تماس |
| `symbols.groups.transport` | Transport | حمل و نقل |
| `symbols.groups.danger` | Danger | هشدار و خطر |
| `symbols.groups.other` | Other | دیگر |

## Design of part 3

```json
"text": "Price {price} only today",
"styles": [
  { "from": 6, "to": 13, "weight": 700, "size_pt": 24 },
  { "from": 19, "to": 24, "underline": true }
]
```

- `text` stays one plain text, so columns, lists and old code go on working. `styles` says
  what is different for some letters: `weight`, `italic`, `underline`, `size_pt`, `font`.
  What is not set is as in the rest of the text.
- `from` and `to` count letters as Unicode code points, `to` is not included. They are
  sorted and do not overlap; `Text::check` refuses anything else.
- **Values:** `runs(text, styles)` in `src/text.rs` cuts the text into pieces of one style. A
  cut inside `{price}` moves to its end, so a value always has the style of its `{`. `fill`
  fills each piece by itself and works out the new `from` and `to`.
- **Drawing:** `set_rich_text` with one `Attrs` for each piece; `Attrs::metrics` gives it its
  size. When the text is made smaller to fit, all sizes become smaller by the same share.
  The line height is that of the biggest letters in the line.
- `keep_numbers_in_order` works on the whole text. It only adds characters, so the places are
  moved by walking through both texts together.
- `Problem::Smaller` gives the size of the text itself, not of its pieces.

**Window**

- The text field stays a normal field. When letters are selected in it, the buttons for bold,
  italic, underline, size and font act on these letters, else on the whole text. The label
  itself shows the result. Above the buttons stands `For the selected letters`
  (`برای حروف انتخاب‌شده`) or `For the whole text` (`برای همهٔ متن`).
- A change of the whole text takes this one setting out of all styles, as in other
  programs.
- **Typing moves the styles.** `ui/src/lib/styles.ts`, with unit tests:
  `moveStyles(styles, before, after)` finds what was typed from the common start and end of
  both texts. Letters typed inside a style or right behind it get its style. A style without
  letters is removed. `setStyle(styles, from, to, change)` cuts and joins.
- JavaScript counts in UTF-16, the file in code points: one function converts, and only
  there.

## Design of part 4

- New field `effect` of `Text`, not set by default:

  ```json
  "effect": { "kind": "inflate", "amount": 40 }
  ```

| `kind` | What it does | `amount` |
|---|---|---|
| `slant` | Leans to the side | -100 to 100: up to 45 degrees left or right |
| `stretch` | Fills the whole box, in both directions | not used |
| `inflate` | Higher in the middle; below 0, lower in the middle | -100 to 100 |
| `fade` | Gets smaller to the end; below 0, to the start | -100 to 100 |
| `rise` | Runs up; below 0, down | -100 to 100: up to 45 degrees |
| `arc` | Along the upper half of the ellipse in the box; below 0, along the lower half | -100 or 100 |
| `circle` | Once around the ellipse in the box, starting at the top left | 0 to 100: how far around the start is |

- **One way for all of them:** the outlines of the letters are taken from
  `SwashCache::get_outline_commands`, their curves are cut into short straight pieces (at
  most 2 dots long), every point is moved by a function `(x, y) -> (x, y)`, and `zeno` fills
  the result (`src/paths.rs` of [Shapes and pictures](shapes-and-pictures.md), or `Mask` as in
  `src/smooth.rs`). So Persian letters stay joined, also around a circle.
- The text is laid out in one line per typed line, without breaks at words. `size_pt` is the
  largest size; the result is made smaller until it lies in the box. `stretch` does not use
  the size. For `arc` and `circle` the text must be shorter than its way, else it is made
  smaller, down to 4 pt, and then gives the usual error.
- Works together with weight, italic, underline and `background`. Not with `styles`: the window
  offers only one of the two, and `check` refuses both.
- **Window:** a select **Effect** (`جلوه`) and a slider **Amount** (`مقدار`).

| English | Persian |
|---|---|
| None, Slant, Stretch, Inflate, Fade, Rise, Arc, Circle | ندارد، مورب، کشیده، بادکرده، محو تدریجی، بالارونده، کمان، دایره |

## Tasks

**Part 1**

1. Core: italic and underline.
2. Core: line spacing, line breaks and background.
3. Window: settings, texts, documents, examples.

**Part 2**

1. Core: `skip_empty_lines` in `fill.rs` and `painter.rs`.
2. Window: the switch.
3. Symbols: files, names and sources.
4. Window: the dialog.

**Part 3**

1. Core: `styles`, `runs`, the checks, `fill`.
2. Core: drawing with `set_rich_text`.
3. Window: `styles.ts` with unit tests.
4. Window: the buttons in `TextSettings.svelte`.
5. Texts and documents.

**Part 4**

1. Core: outlines and the seven effects in `src/effects.rs`.
2. Window: settings, texts, documents, examples.

## Checks

Part 1:

1. `test` The files in `examples/` give the same bitmap as before.
2. `test` Italic Dastkhat, regular and bold, Persian and Latin, is slanted, is not cut at
   the sides, and uses no other font.
3. `test` The underline of `آزمایش` runs under the whole word and stays inside the box.
4. `test` Two lines with a spacing of 2 are twice as far apart as with 1. With 0.5, the top of
   `آ` in the first line is not cut.
5. `test` `wrap: none` keeps `one two three` in one line in a narrow box and makes it smaller.
6. `test` `background: black` gives a black box with white letters, and a line that lies behind
   it cannot be seen. An empty text gives a black box.
7. `browser` All settings work in both languages, and each choice is one undo step.

Part 2:

8. `test` `Name: {name}\nWeight: {weight}\n\nEnd` with an empty weight becomes
   `Name: Tea\n\nEnd`. A line with one empty and one full value stays.
9. `test` With the switch on, the empty weight is not yellow; with it off, it is.
10. `browser` A symbol is added with one click, is sharp at 5 mm and at 60 mm, and is still
    there after saving and opening.
11. `test` Every symbol file can be drawn and has a source in `SOURCES.md`.

Part 3:

12. `test` A style that begins in the middle of `{price}` begins behind it. A value of 9
    letters in place of `{price}` moves the later styles by 2.
13. `test` A phone number with dashes in a Persian line keeps its order, also when a part of it
    is bold.
14. `test` A text with 14 pt and one word of 28 pt, in a box that is too small, keeps the ratio
    1 to 2.
15. `test` (unit, window) Typing before, in, at the end of and after a style; deleting over its
    border; pasting; an emoji in the text.
16. `browser` Select a word, press Bold: only this word is bold on the label. Undo takes it
    back.

Part 4:

17. `test` No effect lets a letter leave the box, for `amount` -100, 0 and 100, for Persian and
    Latin.
18. `test` With `amount` 0, `inflate`, `fade`, `slant` and `rise` give the text without an
    effect, give or take one dot at the edges.
19. `test` `برچسب` around a circle has no gap between joined letters.

## Known limits

- The slant of a font without italic is always 14 degrees.
- A justified text (both sides straight) is not planned.
- Symbols are pictures: they cannot stand inside a line of text.

## Open questions

1. Part 2: which symbols are really needed? The list above is a proposal. Recommended: start
   with it.
2. Part 3: keep the simple text field with buttons (recommended), or write directly on the
   label? The second is far more work.
