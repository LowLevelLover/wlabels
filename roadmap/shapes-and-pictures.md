# Shapes and pictures

More shapes and line styles, more kinds of picture files, another picture for every
row of a list, and tables.

Read [the rules for every part](README.md#rules-for-every-part) first.

| Part | What | Type this |
|---|---|---|
| 1 | SVG, BMP, GIF, WebP, and a picture per row | `/agent-team Build part 1 of roadmap/shapes-and-pictures.md, 2 review rounds` |
| 2 | Diagonal and dashed lines, more shapes, shadows | `/agent-team Build part 2 of roadmap/shapes-and-pictures.md, 1 review round` |
| 3 | Tables | `/agent-team Build part 3 of roadmap/shapes-and-pictures.md, 1 review round` |

Part 2 needs the white inside of [Editing, part 1](editing.md).

## Features

- **Picture files:** SVG (sharp at every size), BMP, GIF and WebP
- **Another picture for every row,** from a column with file names
- **Diagonal lines,** and dashed or dotted lines and outlines
- **More shapes:** triangle, diamond, hexagon, star, arrow, double arrow
- **Shadows** for shapes
- **Tables**

## What is there today

- `src/image.rs`: `open` (122) takes only PNG and JPEG; the file stands in the label as
  base64 (`Image.data`, `src/label.rs:216`). `draw_image` (41) fits it into the box.
- `src/shapes.rs`: `fill_shape` (66) fills a shape from its distance function.
  `draw_line` (54) makes the whole box black, so a line is always straight.
- `zeno` 0.3 is already a dependency. It fills and strokes any path, also dashed.
- `Object::content` (`src/label.rs:470`) gives one text that can hold `{values}`.
- `files.pickPicture` (`ui/src/lib/files.svelte.ts:162`) with a filter for the endings.

## Design of part 1

### More picture files

- `Cargo.toml`: `image` with the features `bmp`, `gif` and `webp` as well, and
  `resvg = { version = "0.51", default-features = false, features = ["raster-images"] }`
  (MIT or Apache-2.0).
- `open` takes PNG, JPEG, BMP, GIF (its first picture) and WebP. The file itself is kept
  as base64, as today.
- **SVG:** a file is an SVG if it is text and has an `<svg` element. It is drawn as big
  as the box needs, not from a finished picture, so it is sharp at every size:
  `draw_image` asks for the size in pixels first, and `resvg` draws it in that size.
  Then `style`, `lightness` and the rest work as for every picture. Its own size is that
  of its `viewBox`.
- **An SVG must not reach other files.** `usvg` opens pictures that an SVG names by their
  path. Switch that off: `image_href_resolver.resolve_string` always gives `None`.
  Pictures inside the SVG file (`data:`) may stay.
- **An SVG with `<text>` is refused** with a clear message. Without the text feature of
  `resvg` the words would be missing on the label, and with it all fonts would be loaded a
  second time.

### Another picture for every row

- New field `file: String` of `Image`, empty by default. It can hold values:
  `{photo}` or `pictures/{code}.jpg`. With a `file`, `data` is empty and not used.
- A path that is not a full one starts at the folder of the list.
- `content()` gives `file` for an image, so it takes values like a text; `fill` puts the
  plain value in. `drawnWith` in `list.svelte.ts` does the same.
- **Reading the file:** `render::draw_object` and `Painter` get the folder of the list.
  `Painter::new` takes it from `label.list`, where the window always has the full path;
  the command `draw_object` gets a new argument `folder`. `draw_image` reads the file,
  then goes on as with `data`.
- An empty value draws nothing and is yellow (`Problem::Empty`, as today). A file that
  is missing or broken is red.
- **Nothing is remembered between two reads.** The print always reads the files again. The
  window draws again when the value changes or the list is read again
  (`list.content` gets the count of reads).
- **Window:** in `ImageSettings`, a `Choice` **Picture** (`تصویر`): `One picture`
  (`یک تصویر`) or `From the list` (`از روی لیست`). The second shows a field with the
  buttons of `InsertColumns`. A new object of this kind is 20 x 20 mm; the picture keeps
  its own shape inside the box, as today.

| English | Persian |
|---|---|
| `has a picture that is not a PNG, JPEG, BMP, GIF, WebP or SVG file.` | `تصویری دارد که PNG، JPEG، BMP، GIF، WebP یا SVG نیست.` |
| `has an SVG picture with text in it. Save it with the text as paths.` | `تصویر SVG نوشته دارد. آن را طوری ذخیره کنید که نوشته به شکل (path) تبدیل شود.` |
| `needs the picture {path}, which cannot be read: {error}` | `به تصویر {path} نیاز دارد که خوانده نمی‌شود: {error!}` |

## Design of part 2

### Paths

`src/paths.rs` (new) draws with `zeno`, with greys at the edges as `cover` wants them:

```rust
/// Fills a path, or draws its outline inside it.
pub(crate) fn draw_path(bitmap: &mut Bitmap, path: &[Command], line: Option<Stroke>)
```

An outline must stay inside the shape. So it is drawn twice as thick, and only what
lies inside the filled path is kept (the smaller of both greys for each dot).

**Solid rectangles, ellipses and straight lines keep the drawing of today**, so old
labels do not change by one dot. Only what is new goes through `draw_path`.

### Lines

New fields of `Line`:

| Field | Meaning |
|---|---|
| `diagonal` | `down` (from the top left corner to the bottom right one) or `up`. Not set: straight, and the whole box is the line. |
| `line_mm` | The thickness of a diagonal line. The default is 0.5. A straight line does not use it. |
| `dash` | `solid` (the default), `dashed` or `dotted` |

- The ends of a diagonal line are cut so that it stays inside its box.
- Window: `ShapeSettings` also for a line, with a `Choice` of three pictures: straight,
  down, up. From straight to diagonal, `line_mm` takes the short side of the box, and the
  box becomes 10 mm high (or wide) if it is lower. Back to straight, the short side
  becomes `line_mm`.

### Dashes

- `dash` also for `Rectangle`, `Ellipse` and the new shapes. Dashes are 3 lines long with
  2 lines between them. Dots are round, one line wide, with one line between them.
- Around a shape, the length is changed a little so that a whole number of dashes fits.
  At a corner nothing special happens.

### More shapes

One new type, because they differ only in their points:

```json
{ "type": "shape", "shape": "star", "x_mm": 5, "y_mm": 5, "width_mm": 20,
  "height_mm": 20, "line_mm": 0.5, "filled": false, "white_inside": false,
  "dash": "solid", "shadow_mm": 0 }
```

- `shape`: `triangle`, `diamond`, `hexagon`, `star` (5 points), `arrow`,
  `double_arrow`. Each is a list of points from 0 to 1, stretched to the box. The arrow
  points right; turning the object gives the other directions.
- **AddBar:** one button **Shapes** (`شکل‌ها`) adds a triangle. The settings have a
  select **Shape** with a small picture of each.

### Shadows

- `shadow_mm` for `Rectangle`, `Ellipse` and `Shape`, 0 by default, at most 5. It falls
  to the right and down.
- The shape becomes smaller by `shadow_mm` at the right and the bottom, so everything
  stays inside the box. The shadow is the same shape, moved, in a grey of dots: every
  second dot of a chess board of 2 x 2 dots. The shape itself hides it, so an outline
  with a shadow has a white inside.

| Key | English | Persian |
|---|---|---|
| `objectNames.shape` | Shapes | شکل‌ها |
| `settings.shape` | Shape | شکل |
| `settings.dash` | Line style | نوع خط |
| `settings.solid`, `dashed`, `dotted` | Solid, Dashed, Dotted | ساده، خط‌چین، نقطه‌چین |
| `settings.direction` | Direction | جهت |
| `settings.shadow` | Shadow (mm) | سایه (میلی‌متر) |

## Design of part 3

```json
{ "type": "table", "x_mm": 5, "y_mm": 5, "width_mm": 60, "height_mm": 30,
  "cells": [["Name", "{name}"], ["Weight", "{weight}"]],
  "widths": [1, 2], "heights": [1, 1],
  "line_mm": 0.3, "font": "Dastkhat", "size_pt": 10,
  "bold_first_row": false, "bold_first_column": true }
```

- `cells` are the rows from top to bottom. All rows have the same number of cells, at
  least 1 and at most 20 each way. `widths` and `heights` are shares: 1 and 2 means that
  the second column is twice as wide. Left out, all are equal.
- **Drawing:** the lines are whole dots thick, shared by neighbours. Each cell is a `Text`
  in a bitmap of its own (as `draw_value` in `src/barcode.rs:75` does it), so wrapping,
  shrinking and Persian work as in every text. A cell that does not fit names itself in
  the message: `has no room for the text in row 2, column 1. Make the box bigger.`
- **Right to left:** the first cell of a row stands on the left, as x does everywhere in
  wlabels. The window offers **Turn the columns around** (`برعکس کردن ستون‌ها`) for Persian
  tables.
- **Several texts in one object:** `Object::content` becomes `contents() -> Vec<&str>`,
  and `fill`, `names_in`, the painter and `drawnWith` go over all of them.
- `Problem::Smaller` gives the smallest text of the table.
- **Window:** `TableSettings.svelte`: a field for each cell, laid out as the table is; +
  and - for rows and columns; the width of each column and the height of each row as a
  number. Columns can be inserted into the cell that has the cursor.

## Tasks

**Part 1**

1. Core: more formats and SVG in `src/image.rs`.
2. Core: `file`, and the folder in `render.rs`, `painter.rs` and `fill.rs`.
3. App: the argument `folder` of `draw_object`; the endings in `pickPicture`.
4. Window: `ImageSettings`, `drawnWith`, reading again.
5. Texts, documents, an example list with pictures.

**Part 2**

1. Core: `src/paths.rs`, lines and dashes.
2. Core: the type `shape` and shadows.
3. Window: settings, the button, the types.
4. Texts, documents, `examples/all-objects.json`.

**Part 3**

1. Core: `contents()`, without a table yet; all tests stay green.
2. Core: the table.
3. Window: `TableSettings` and the button.
4. Texts, documents, examples.

## Checks

Part 1:

1. `test` The same small drawing as BMP, GIF, WebP and PNG gives the same bitmap.
2. `test` An SVG circle of 20 mm has the dots of an `ellipse` of 20 mm, give or take one
   dot at the edge. At 5 mm and 80 mm it is as smooth.
3. `test` An SVG with `<image href="/etc/hostname">` or a picture next to it does not read
   that file. An SVG with `<text>` is refused.
4. `test` A list with `a.png`, an empty cell and `missing.png` gives a picture, a yellow
   and a red row, and the red one stops the print. No byte reaches `lp`.
5. `test` `pictures/{code}.jpg` is read from the folder of the list, not from the folder of
   the program.
6. `browser` Next row shows the next picture. After the file was changed on disk, "Read
   again" shows the new one.
7. `browser` 1000 rows with photos: the check of the rows does not stop the window from
   being used.

Part 2:

8. `test` The files in `examples/` give the same bitmap as before.
9. `test` No dot of a diagonal line, a dashed outline, a star or a shadow lies outside the
   box or is cut off.
10. `test` A dashed square has the same number of dashes on all sides and no short one at
    the end.
11. `test` A shape with a white inside and a shadow hides what is behind the shape, not
    what is behind the shadow.
12. `browser` Every shape can be added, turned, resized, saved and opened again.

Part 3:

13. `test` A table of 2 x 2 with shares 1 and 2 has its middle line at a third, and all
    lines have the same thickness.
14. `test` `{name}` in a cell is filled in for every row; a missing column is red.
15. `browser` Adding and removing rows and columns keeps the other texts; each is one undo
    step.

## Known limits

- No text in SVG files, no moving GIFs, no PDF or EPS pictures.
- A picture from a list is not stored in the label: the files must stay where they are.
- Shadows only for shapes, not for texts and pictures.
- Cells cannot be joined, and all cells have the same font and size.

## Open questions

1. Part 1: may a label name pictures by their path also without a list, so that a logo
   that was changed is used by all labels? Recommended: no, as it is today.
2. Part 3: should a cell also be able to hold a barcode? Recommended: no, a barcode
   object can be put on top of an empty cell.
