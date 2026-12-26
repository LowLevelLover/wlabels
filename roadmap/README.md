# Roadmap

What wlabels gets next, compared with gLabels, Label LIVE and BarTender
UltraLite. Each plan is complete enough to be built in sessions of its own.

| Order | Plan | Parts |
|---|---|---|
| 1 | [Barcodes](barcodes.md) | 3 |
| 2 | [Editing](editing.md) | 3 |
| 3 | [Shapes and pictures](shapes-and-pictures.md) | 3 |
| 4 | [Text](text.md) | 4 |
| 5 | [Data](data.md) | 3 |
| 6 | [Printing and labels](printing.md) | 5 |
| 7 | [Templates, the command, Windows and Mac](templates-and-platform.md) | 3 |

The order is a proposal. Only these parts need another one first:

| Part | Needs |
|---|---|
| Shapes and pictures 2 (white inside, shadows) | Editing 1 (white that covers) |
| Text 1 (white on black) | Editing 1 (white that covers) |
| Text 2 (symbols) | Shapes and pictures 1 (SVG) |
| Data 2 (own values) | Data 1 (`{now}` and the new formulas) |
| Data 3 (serial numbers) | Data 2 |
| Printing 5 (sheets) | Printing 2 (PDF) and 4 (normal printers) |
| Templates 2 (lists in the command) | Best after Data 2 and 3, else asked values and serial numbers come later |

## How to build a part

Every part is built with the `/agent-team` skill. Only you can start it, by
typing it in a new session, with Opus 5.6 or newer and `/effort xhigh`:

```
/agent-team Build part 1 of roadmap/barcodes.md, 2 review rounds
```

Each part has its own line to copy. Build one part per session, in the order of
the plan. The number of review rounds is a proposal: 2 where label files, lists
or real prints are at risk, else 1.

## Rules for every part

The team lead copies these into the `design.md` of the session.

1. **Read first.** The plan, this page, and the code it names. The line numbers
   are those of commit `17efaaa`; later the code has moved, so look for the
   names. If the code and the plan do not agree, the code is right.
2. **Ask the open questions** of the part before anything is built, with the
   recommended answer first. Everything else in the plan is decided.
3. **Old label files stay as they are.** They open, look and print exactly as
   before, byte for byte. A new field has a default that means "as before", and it
   is not written when it has its default (`skip_serializing_if`, as in
   `src/label.rs:113`). An older wlabels refuses a file with a new field. That is
   accepted.
4. **What you see is what is printed.** The window shows the bitmap of the core
   (`render::draw_object`). Nothing is drawn a second time in the window.
5. **One wrong label stops the whole print** (`print_labels`,
   `app/src/commands.rs:189`). A new way to go wrong becomes a `Problem`
   (`src/painter.rs:16`): `Broken` is red, everything else is yellow.
6. **Two languages.** Every text of the window is in `ui/src/lib/texts.ts` and in
   `texts-persian.ts`. Every message of `src/` and `app/src/` has a line in
   `messages-persian.ts`. `ui/tests/unit/persian.test.ts` fails if one is
   missing. In core messages about an object, the sentence starts with a verb
   ("has no data.").
7. **No real print.** Tests use only the fake `lp` in `tests/data/fake-lp`. For a
   print on the real printer, ask the user first and say how many labels it
   uses, as few as possible. The roll of the user is 101 x 63.5 mm.
8. **No size corrections.** The printer was measured at 11.81 dots per mm, which
   is what 300 dpi gives.
9. **Git.** Work on `master`, no new branch. Commit and push only when the user
   asks.
10. **New libraries** must have a licence that fits GPL-3.0-or-later (MIT,
    Apache-2.0, BSD, ISC and OFL do). Take the version of the plan or a newer
    one, and commit `Cargo.lock`.
11. **Documents.** Update `README.md` (the window, and the fields of the label
    file), the user parts of `README.fa.md`, and `examples/all-objects.json` for a
    new kind of object. Then take the finished features out of the plans in both
    READMEs, and write "Done" beside the part in its plan.
12. **As simple as possible.** Reuse what is there. No setting that nobody asked
    for, no dead code.

## A new kind of object

These places have to know it. The compiler finds the Rust ones, except the last
two.

- `src/label.rs`: the struct, `Object` (line 98), `check` (424), `content` (470),
  `area` (480), `kind` (494)
- `src/render.rs:38`: drawing it
- `src/fill.rs:31`: only if it takes `{values}`
- `src/painter.rs:222` `dots_to_keep_free`: only if it needs a white border
- `ui/src/lib/label.ts`: the type, `FileObject` (56), `newObject` (114)
- `ui/src/lib/list.svelte.ts:101` `drawnWith`: only if it takes `{values}`
- `ui/src/lib/components/AddBar.svelte:22` and `Settings.svelte:40`
- `ui/src/lib/texts.ts:6` and `:18`, `texts-persian.ts`, and the names in
  `messages-persian.ts:75`

## Commands

All inside `nix develop`:

```sh
cargo test                          # the library and the command
cargo clippy --workspace --all-targets
cargo fmt --all
npm ci --prefix ui
npm run check --prefix ui
cargo tauri build --no-bundle       # before the tests of the window
npm test --prefix ui                # unit tests, then the real app on a hidden screen
```
