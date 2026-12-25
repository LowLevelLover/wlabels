<!-- The rows of the list. Only the ones in view exist, so that a list of many
     thousand products scrolls well. A click into a cell changes its value. -->
<script lang="ts">
  import SettingsIcon from '@lucide/svelte/icons/settings';
  import { untrack } from 'svelte';
  import { Checkbox } from '$lib/components/ui/checkbox';
  import { editor } from '$lib/editor.svelte';
  import { files, leaveField } from '$lib/files.svelte';
  import { list } from '$lib/list.svelte';
  import { still } from '$lib/motion.svelte';
  import { texts } from '$lib/texts';
  import { visibleRange } from '$lib/visible-range';

  /** The height of the header and of each row, in pixels. */
  const ROW_HEIGHT = 32;
  /** Rows that exist above and below the ones in view. */
  const EXTRA_ROWS = 5;
  /** The columns are as wide as the longest of the first values, within these
      numbers of characters. */
  const LOOK_AT_ROWS = 200;
  const NARROWEST = 6;
  const WIDEST = 40;

  let scroller = $state<HTMLElement>();
  let scrolled = $state(0);
  let height = $state(0);

  /** The columns of the file, then the calculated ones. `today` is only shown
      without a list, where there is nothing else to see. */
  const names = $derived.by(() => {
    const all = list.values?.names ?? [];
    if (!list.hasList || editor.table.names.includes('today')) return all;
    return all.filter((name) => name !== 'today');
  });
  const columns = $derived(
    names.map((name) => ({
      name,
      /** Where it is in the file; -1 for a calculated column. */
      file: editor.table.names.indexOf(name),
      /** Where it is in the values. */
      value: list.values!.names.indexOf(name),
      formula: Boolean(editor.label.columns?.[name]?.formula),
    })),
  );

  /** What a cell shows: what the list holds, or what the formula makes. */
  function shownIn(row: number, file: number, value: number): string {
    const text = file < 0 ? list.values?.rows[row]?.[value]?.shown : editor.table.rows[row]?.[file];
    return text ?? '';
  }

  // Worked out anew only for other columns, so that typing moves nothing.
  const allNames = $derived(names.join('\n'));
  const widths = $derived.by(() => {
    allNames; // The only thing that this waits for: all below is untracked.
    return untrack(() =>
      columns.map(({ name, file, value }) => {
        const first = Array.from(
          { length: Math.min(editor.table.rows.length, LOOK_AT_ROWS) },
          (_, row) => shownIn(row, file, value),
        );
        const longest = Math.max(name.length + 3, ...first.map((text) => text.length));
        return Math.min(Math.max(longest, NARROWEST), WIDEST);
      }),
    );
  });
  const template = $derived(
    ['4.5rem', ...widths.map((width) => `minmax(calc(${width}ch + 1rem), ${width}fr)`)].join(' '),
  );
  const narrowest = $derived(
    `calc(4.5rem + ${widths.reduce((sum, width) => sum + width, 0)}ch + ${widths.length}rem)`,
  );

  const count = $derived(editor.table.rows.length);
  const inView = (top: number) =>
    visibleRange(top, height - ROW_HEIGHT, ROW_HEIGHT, count, EXTRA_ROWS);
  const range = $derived(inView(scrolled));
  const visible = $derived(
    Array.from({ length: range.end - range.first }, (_, i) => range.first + i),
  );

  /** The cell that is being changed. `column` counts the columns of the file. */
  let editing = $state<{ row: number; column: number }>();
  /** Its value before the typing, for Escape. */
  let before = '';

  // The row on the label stays in view, for example when the pager moves on.
  $effect(() => {
    const top = list.current * ROW_HEIGHT;
    untrack(() => {
      const view = scroller!.clientHeight - ROW_HEIGHT;
      const now = scroller!.scrollTop;
      let wanted = now;
      if (top < now) wanted = top;
      else if (top + ROW_HEIGHT > now + view) wanted = top + ROW_HEIGHT - view;
      if (wanted === now) return;
      // A far way is not worth seeing. A field that is typed in is in view at once.
      const jump = still() || editing !== undefined || Math.abs(wanted - now) > view;
      scroller!.scrollTo({ top: wanted, behavior: jump ? 'instant' : 'smooth' });
    });
  });

  function scroll() {
    const top = scroller!.scrollTop;
    // The field must not vanish while it is being typed in.
    const { first, end } = inView(top);
    if (editing && (editing.row < first || editing.row >= end)) leaveField();
    scrolled = top;
  }

  function edit(row: number, column: number) {
    list.current = row;
    editing = { row, column };
  }

  // Untracked: what the focus reads must not run this again while typing.
  function focusCell(input: HTMLInputElement) {
    untrack(() => {
      input.focus();
      input.select();
    });
  }

  function startStep(row: number, column: number) {
    before = editor.table.rows[row][column];
    // One stay in a cell is one undo step.
    editor.begin();
  }

  function endStep(row: number, column: number) {
    editor.end();
    if (editing?.row === row && editing.column === column) editing = undefined;
  }

  /** Enter goes down, Tab goes to the side, Escape takes the old value back. */
  function key(event: KeyboardEvent, row: number, column: number) {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      list.setCell(row, column, before);
      leaveField();
    } else if (event.key === 'Enter') {
      if (row + 1 < count) edit(row + 1, column);
      else leaveField();
    } else if (event.key === 'Tab') {
      // Cells of all rows in one line; calculated cells are not among them.
      const cells = editor.table.names.length;
      const next = row * cells + column + (event.shiftKey ? -1 : 1);
      if (next >= 0 && next < count * cells) edit(Math.floor(next / cells), next % cells);
      else leaveField();
    } else {
      return;
    }
    event.preventDefault();
  }
</script>

<div
  class="min-h-0 flex-1 overflow-auto"
  bind:this={scroller}
  bind:clientHeight={height}
  onscroll={scroll}
>
  <div role="table" class="w-full text-sm" style:min-width={narrowest}>
    <div
      role="row"
      class="bg-muted sticky top-0 z-10 grid h-8 border-b"
      style:grid-template-columns={template}
    >
      <div role="columnheader" class="flex items-center justify-center border-e">
        {texts.pager.row}
      </div>
      {#each columns as { name, formula, file } (name)}
        <div role="columnheader" class="min-w-0 border-e">
          <button
            class={[
              'hover:bg-accent flex size-full items-center gap-1.5 px-2',
              file < 0 && 'text-column',
            ]}
            title={texts.list.settings(name)}
            aria-label={texts.list.settings(name)}
            onclick={() => (files.column = { name })}
          >
            <span class="min-w-0 flex-1 truncate text-start" dir="auto">{name}</span>
            {#if formula}
              <span class="font-serif italic" title={texts.list.formula}>ƒ</span>
            {/if}
            <SettingsIcon class="text-muted-foreground size-3.5 shrink-0" />
          </button>
        </div>
      {/each}
    </div>

    <div class="relative" style:height="{count * ROW_HEIGHT}px">
      {#each visible as row (row)}
        {const colour = $derived(list.colour(row))}
        <div
          role="row"
          data-row={row + 1}
          aria-selected={list.current === row}
          class={[
            'absolute inset-x-0 grid h-8 border-b transition-colors',
            list.current === row && 'bg-column-soft',
          ]}
          style:top="{row * ROW_HEIGHT}px"
          style:grid-template-columns={template}
        >
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <div
            role="rowheader"
            tabindex="-1"
            data-colour={colour}
            class={[
              'flex items-center gap-2 border-e ps-3 tabular-nums transition-colors',
              colour === 'red' && 'bg-bad text-bad-foreground',
              colour === 'yellow' && 'bg-warn text-warn-foreground',
              !colour && 'text-muted-foreground',
            ]}
            onclick={() => (list.current = row)}
          >
            {#if list.hasList}
              <!-- A tick is not a choice of the row. -->
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <span class="flex" onclick={(event) => event.stopPropagation()}>
                <!-- Its wider area for the pointer would cover the number. -->
                <Checkbox
                  class="after:inset-x-0"
                  aria-label={texts.list.tick(row + 1)}
                  bind:checked={
                    () => list.ticked.has(row),
                    (on) => (on ? list.ticked.add(row) : list.ticked.delete(row))
                  }
                />
              </span>
            {/if}
            {texts.number(row + 1)}
          </div>

          {#each columns as { name, file, value } (name)}
            {const cell = $derived(list.values?.rows[row]?.[value])}
            {const shown = $derived(shownIn(row, file, value))}
            <div
              role="cell"
              class={[
                'relative min-w-0 border-e',
                cell?.error && 'bg-bad text-bad-foreground',
                file < 0 && !cell?.error && 'text-column',
              ]}
              title={cell?.error && texts.message(cell.error)}
              aria-label={texts.list.cell(name, row + 1)}
            >
              {#if editing?.row === row && editing.column === file}
                <input
                  {@attach focusCell}
                  class="bg-background text-foreground outline-selection absolute inset-0 w-full px-2 outline-2 -outline-offset-2"
                  dir="auto"
                  aria-label={texts.list.cell(name, row + 1)}
                  value={shown}
                  onfocus={() => startStep(row, file)}
                  oninput={(event) => list.setCell(row, file, event.currentTarget.value)}
                  onblur={() => endStep(row, file)}
                  onkeydown={(event) => key(event, row, file)}
                />
              {:else}
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <div
                  class="flex size-full items-center px-2"
                  onclick={() => (file < 0 ? (list.current = row) : edit(row, file))}
                >
                  <span class="w-full truncate" dir="auto">{shown}</span>
                </div>
              {/if}
            </div>
          {/each}
        </div>
      {/each}
    </div>
  </div>
</div>
