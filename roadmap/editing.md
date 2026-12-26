# Editing

What makes the work in the window faster: clipboard, order, locks, recent files,
a grid and inches.

Read [the rules for every part](README.md#rules-for-every-part) first.

| Part | What | Type this |
|---|---|---|
| 1 | White that covers, order, clipboard | `/agent-team Build part 1 of roadmap/editing.md, 2 review rounds` |
| 2 | Lock, objects that are not printed, flip | `/agent-team Build part 2 of roadmap/editing.md, 1 review round` |
| 3 | Recent files, grid, inches | `/agent-team Build part 3 of roadmap/editing.md, 1 review round` |

## Features

- **Copy, cut and paste** (Ctrl+C, Ctrl+X, Ctrl+V), also between two labels and two
  windows
- **Bring to front, send to back**, and shapes with a white inside that hides what is
  behind them
- **Lock** an object, so that it cannot be moved or changed by accident
- **Objects that are not printed:** notes and helper lines for the window only
- **Flip** left to right and top to bottom
- **Recent files**
- **A grid** that is shown and that objects snap to
- **Inches** beside millimetres

## What is there today

- `ui/src/lib/actions.ts`: one function per action on the selected objects;
  `duplicateSelected` (81) already gives copies new ids and new group numbers.
- `ui/src/lib/keys.ts`: `outsideFields` (59) holds the keys for objects. C, X, V and
  the brackets are free.
- `src/bitmap.rs`: a dot only knows how much black covers it. `add` (68) says "Its white
  dots cover nothing", so the order of the objects makes no difference on paper.
- `ui/src/lib/components/ObjectView.svelte:110`: in the window, smaller objects lie
  on top, so that they can be reached with the mouse.
- `ui/src/lib/geometry.ts`: `snap` (103) goes to the nearest line, or else to a whole
  0.1 mm.
- The window keeps `printer` and `theme` in `localStorage`.

## Design of part 1

### White that covers

This is the base for the order, for white text on black
([Text](text.md)) and for shadows ([Shapes](shapes-and-pictures.md)).

- `Bitmap` gets a second layer, `hides: Vec<bool>`: the dots that hide what is
  behind the object. It is empty for an object that hides nothing, which is every
  object of today.
- `Bitmap::hide(x, y)` sets one dot. `add` first makes the dots white that `other`
  hides, then adds its black. `turned` and `halved` take the layer with them.
- `to_transparent_png`: a dot that hides is not see-through. Its grey is
  `255 - coverage` and its alpha is 255; every other dot stays as today.
- `Painter::check`: an object that hides black dots of a value before it gives the
  yellow `Overlaps`, like black on black. A value on top of a white inside gives
  nothing.
- **The first use:** `white_inside: bool` for `Rectangle` and `Ellipse` (default
  `false`): the inside of the outline is white. With `filled` it has no meaning, and
  the window shows only one of the two: a `Choice` **Inside** (`داخل`) with `See-through`
  (`شفاف`), `White` (`سفید`), `Black` (`سیاه`) takes the place of the switch
  "Filled".

### Order

The order in the file is the order on paper: a later object lies on top.

- `orderSelected('front' | 'back')` in `actions.ts` moves the selected objects to the
  end or the start of `label.objects`. Among each other they keep their order.
- Keys: **Ctrl+]** front, **Ctrl+[** back. `keyName` (`keys.ts:27`) needs the codes
  `BracketRight` and `BracketLeft`, because a Persian keyboard gives other letters.
  Two buttons in `ObjectButtons.svelte`.
- **The window has to show the same order, but small objects must stay easy to reach.**
  So `ObjectView` gives two elements beside each other instead of one: the picture,
  with the place in the file as its `z-index`, and above all pictures the box that is
  clicked, with the `z-index` of today. Both take the same place and size, and both
  move with `glide`. The dragged copies (`Canvas.svelte`, `live.lifted`) take both.

### Clipboard

- The text on the clipboard is `{"wlabels":1,"objects":[…]}`, with the objects as in a
  label file. So it also works between two windows of wlabels.
- Library: `tauri-plugin-clipboard-manager` 2.5 (MIT or Apache-2.0), with only
  `clipboard-manager:allow-read-text` and `allow-write-text` in
  `app/capabilities/`. The clipboard of the browser itself is not used: WebKitGTK may
  ask the user or refuse.
- New command in `app/src/commands.rs`:

  ```rust
  /// The objects in a text that was copied in wlabels. Not set for any other text.
  pub async fn read_objects(text: String) -> Result<Option<Vec<Object>>, String>
  ```

  It reads and checks each object with the types of the core, so that defaults are
  filled in and nothing wrong gets into the label.
- `ui/src/lib/clipboard.ts`: `copySelected()`, `cutSelected()`, `paste()`. Copying and
  duplicating share one function that gives new ids and group numbers.
- **Where a pasted object lands:** at its old place. If an object of the same type and
  size already stands exactly there, all are moved by 2 mm (`COPY_OFFSET_MM`), as often
  as needed. `keepInside` makes objects fit a smaller label. After pasting, the new
  objects are selected. It is one undo step.
- `{price}` stays `{price}`. If the other label does not have the column, the object
  says so, as today.
- Any other text on the clipboard does nothing.
- In a text field, the keys belong to the field, as today.

## Design of part 2

Four new fields of `Area` (`src/label.rs:113`), all `false` when not written:

| Field | Meaning |
|---|---|
| `locked` | Only for the window: cannot be moved, resized, changed or deleted there. |
| `not_printed` | Shown in the window, not on paper. |
| `flip_horizontal` | The content is flipped left to right, before it is turned. |
| `flip_vertical` | The content is flipped top to bottom, before it is turned. |

**Lock**

- A locked object can be selected, copied and aligned to by others. Its settings are
  shown but switched off, and only **Unlock** works. The selection has no handles.
- Moving, aligning, turning, resizing, cutting and deleting leave locked objects out.
  In a drag of several, the locked ones stay behind. The check stands in one place:
  `editor.selectedObjects` gets a sister `editor.changeable`, which `actions.ts` and
  `gestures.svelte.ts` use.
- A group is locked as a whole: the button sets all its objects.
- A click selects a locked object only if nothing else is under the pointer, so that a
  locked frame is not in the way. Ctrl+A leaves locked ones out.
- `keepInside` still corrects locked objects when the label gets smaller, else the
  file could not be saved.

**Not printed**

- `Painter::paint` and `check` skip such an object: it is not on the label, it does
  not overlap anything and it cannot stop a print. `LabelCard` skips it as well.
- `needs_values` (`src/label.rs:347`) skips it too.
- In the window it has 40% of its darkness and a thin dashed outline.

**Flip**

- `Bitmap::flipped(horizontal, vertical)`, used in `draw_with_size` before `turned`
  (`src/render.rs:48`).
- The buttons mean what the eye sees. For an object that is turned by 90 or 270, the
  left-right button sets `flip_vertical`, and the other way round. Turning the object
  or the label needs no change.
- Not for barcodes and QR codes (the button is off): scanners cannot read them
  mirrored.

| Key | English | Persian |
|---|---|---|
| `settings.toFront` | Bring to front (Ctrl+]) | آوردن به رو (Ctrl+]) |
| `settings.toBack` | Send to back (Ctrl+[) | بردن به پشت (Ctrl+[) |
| `settings.lock`, `unlock` | Lock, Unlock | قفل کردن، باز کردن قفل |
| `settings.notPrinted` | Do not print | چاپ نشود |
| `settings.flipHorizontal` | Flip left to right | قرینهٔ افقی |
| `settings.flipVertical` | Flip top to bottom | قرینهٔ عمودی |

## Design of part 3

**Recent files**

- `localStorage` key `recent`: up to 8 full paths, the newest first. A file goes in
  when it is opened or saved.
- A small arrow beside **Open** in `TopBar.svelte` opens the list: the file name, and
  below it the folder in grey. `files.openLabel(path?)` skips the file window when it
  gets a path; the question about unsaved changes stays.
- A file that is gone gives the usual error and leaves the list.

**Grid**

- A button in the top bar beside the zoom switches it. Its menu has the step: 1, 2, 5
  or 10 mm (in inches: 1/16, 1/8, 1/4, 1/2). `localStorage` key `grid`.
- `Canvas.svelte` draws it as a CSS background of the label, under the objects.
- With the grid on, `snap` (`geometry.ts:103`) goes to the nearest line of another
  object as today, or else to the grid instead of to 0.1 mm. Alt switches both off, as
  today.
- The grid is never on paper.

**Inches**

- Only the window changes. The file, the commands and all calculations stay in
  millimetres.
- `ui/src/lib/unit.svelte.ts`: `unit.code` is `mm` or `in` (`localStorage` key `unit`,
  at first `mm`), with `shown(mm)` and `toMm(value)`. Inches have 3 digits after the
  point.
- `NumberField` gets `length`: such a field shows and reads the chosen unit. All fields
  with `(mm)` in their name are lengths; the unit moves out of these texts into one
  function: `texts.settings.width` is `Width`, and the field adds `(mm)` or `(in)`.
- A value that is shown but not changed is never rounded: a field writes only after
  typing, as today.
- The choice stands in the settings of the label. The arrow keys keep their steps.

| Key | English | Persian |
|---|---|---|
| `topBar.recent` | Recent files | فایل‌های اخیر |
| `topBar.grid` | Grid | شبکه |
| `settings.unit` | Unit | واحد |
| `settings.mm`, `settings.inch` | mm, inch | میلی‌متر، اینچ |

## Tasks

**Part 1**

1. Core: the layer `hides` in `src/bitmap.rs`, `white_inside` in the shapes, `check`
   in the painter.
2. App: the clipboard plugin and `read_objects`.
3. Window: `ObjectView` and `Canvas` in two layers.
4. Window: order, clipboard, keys, buttons, the choice **Inside**.
5. Texts, documents, examples.

**Part 2**

1. Core: the four fields, `flipped`, the painter and `needs_values`.
2. Window: `editor.changeable`, actions, gestures and the handles.
3. Window: buttons, switched off settings, the look of objects that are not printed.
4. Texts and documents.

**Part 3**

1. Window: recent files.
2. Window: grid.
3. Window: the unit, `NumberField` and the texts.

## Checks

Part 1:

1. `test` The files in `examples/` give the same bitmap and TSPL bytes as before.
2. `test` A black square, then a rectangle with `white_inside` over half of it: that
   half is white, except the outline. In the other order the square stays whole. The
   same for a label that is turned by 90 degrees.
3. `test` A `{price}` under a later white inside is yellow (`Overlaps`), on top of it
   nothing is reported.
4. `browser` The window shows the same as the preview picture for both orders, also
   while dragging.
5. `browser` A small text inside a big frame can still be clicked when the frame is in
   front.
6. `browser` Copy, New, paste: the objects stand at the same place. Paste again: 2 mm
   further. One undo takes one paste back.
7. `browser` A pasted group is a new group. Cut and paste keeps it.
8. `browser` Pasting a 90 mm wide object into a 50 mm label makes it fit.
9. `browser` With other text on the clipboard, or
   `{"wlabels":1,"objects":[{"type":"text"}]}`, the label does not change; the second
   shows an error.
10. `browser` Ctrl+C in a text field copies the letters, not the object. All keys also
    work with a Persian keyboard layout.
11. `browser` The speed tests (`ui/tests/app/speed.test.ts`) still pass with two
    elements per object.

Part 2:

12. `browser` A locked object does not move by mouse, arrow keys or align, and Del and
    Ctrl+X leave it. After Unlock all of this works.
13. `browser` A locked frame around a text: a click on the text selects the text.
14. `test` A `not_printed` EAN-13 with wrong data does not stop the print, and its dots
    are not in the job.
15. `test` All eight mixtures of the two flips and the turns 0 and 90 give the right
    corner black, from a picture with one black corner.
16. `browser` Flip left to right on an object turned by 90 flips it left to right for
    the eye.

Part 3:

17. `browser` Opening 9 files keeps the last 8. A deleted file shows an error and is
    gone from the list.
18. `browser` With a 5 mm grid, an object dropped at 12.2 mm lands at 10 mm; near the
    edge of another object it lands at that edge; with Alt at 12.2.
19. `browser` In inches, 25.4 mm is `1`. Typing `2` writes 50.8 into the file. Looking
    at a label in inches does not make it unsaved.

## Known limits

- The clipboard holds objects of wlabels only. Pictures and texts from other programs
  are not pasted.
- There is no "one step to the front".
- The grid starts at the top left corner and cannot be moved.

## Open questions

1. Part 1: should Ctrl+V with a normal text on the clipboard make a new text object?
   Recommended: no, as nobody asked for it.
2. Part 3: is the smallest step of the arrow keys fine as it is (0.5 mm), also with a
   grid? Recommended: yes.
