<!-- How one column is put on the label: its format and its formula. Also the
     way to add a column. The line at the bottom shows what a row becomes. -->
<script lang="ts">
  import { calculate, type Cell } from '$lib/backend';
  import Choice from '$lib/components/settings/Choice.svelte';
  import { Button } from '$lib/components/ui/button';
  import * as Dialog from '$lib/components/ui/dialog';
  import { Input } from '$lib/components/ui/input';
  import { Switch } from '$lib/components/ui/switch';
  import { editor } from '$lib/editor.svelte';
  import { files } from '$lib/files.svelte';
  import type { Column } from '$lib/label';
  import { list } from '$lib/list.svelte';
  import { texts } from '$lib/texts';
  import InsertColumns from './InsertColumns.svelte';

  /** Not set for a new column. It stays the same while the dialog is open. */
  const opened = files.column!.name;
  const isNew = opened === undefined;
  const inList = !isNew && editor.table.names.includes(opened);
  /** The column that the app adds itself: only its style can be chosen. */
  const isToday = opened === 'today' && !inList;
  /** A column that exists only through its formula. */
  const calculated = !isNew && !inList && !isToday;
  const all = list.values?.names ?? [];

  let typed = $state('');
  const name = $derived(opened ?? typed.trim());
  let draft = $state<Column>({ ...editor.label.columns?.[opened ?? ''] });
  let field = $state<HTMLInputElement | null>(null);

  const nameError = $derived.by(() => {
    if (!isNew || !name) return;
    if (/[{}"]/.test(name)) return texts.column.wrongName;
    if (all.includes(name)) return texts.column.nameTaken;
  });
  // Without a list, a new column can only be a calculated one.
  const ready = $derived(
    name !== '' && !nameError && (!isNew || list.hasList || Boolean(draft.formula?.trim())),
  );

  /** What a formula can use: the columns before this one, itself and today. */
  const usable = $derived.by(() => {
    if (isNew) return all;
    const before = all.slice(0, all.indexOf(name) + (inList ? 1 : 0));
    return [...new Set([...before, 'today'])];
  });

  /** The draft as the label file holds it: without what is the default. */
  function settings(): Column {
    const { show, persian_digits, thousands, decimals, style, formula } = draft;
    return {
      ...(show && show !== 'text' && { show }),
      ...(persian_digits && { persian_digits }),
      ...(thousands && { thousands }),
      ...(decimals !== undefined && { decimals }),
      ...(style && style !== 'persian' && { style }),
      ...(formula?.trim() && { formula }),
    };
  }

  // The row on the label, as this column would make it.
  const row = list.current;
  let preview = $state<Cell>();
  /** What the list itself holds there. Only a column of the list has that. */
  const inFile = $derived(editor.table.rows[row]?.[editor.table.names.indexOf(name)] ?? '');

  $effect(() => {
    const cells = editor.table.rows[row];
    const column = name;
    // A new column without a formula is just empty.
    if (!cells || !ready || (isNew && !draft.formula?.trim())) {
      preview = undefined;
      return;
    }
    const columns = { ...$state.snapshot(editor.label.columns), [column]: settings() };
    let wanted = true;
    calculate({ names: editor.table.names, rows: [cells] }, columns).then((values) => {
      if (wanted) preview = values.rows[0][values.names.indexOf(column)];
    });
    return () => (wanted = false);
  });

  const close = () => (files.column = undefined);

  function done(event: SubmitEvent) {
    event.preventDefault();
    if (!ready) return;
    const column = settings();
    // A new column without a formula is an empty one in the list.
    if (isNew && !column.formula) list.addColumn(name);
    else {
      editor.change((label) => {
        const columns = { ...label.columns, [name]: column };
        // Nothing to remember: all is as usual, or the column is removed.
        if (Object.keys(column).length === 0 || (calculated && !column.formula)) {
          delete columns[name];
        }
        label.columns = Object.keys(columns).length ? columns : undefined;
      });
    }
    close();
  }

  const shows = [
    { value: 'text', name: texts.column.text },
    { value: 'number', name: texts.column.number },
    { value: 'date', name: texts.column.date },
    { value: 'barcode', name: texts.column.barcode },
  ] as const;
  const digits = [
    { value: 'latin', name: '123' },
    { value: 'persian', name: '۱۲۳' },
  ] as const;
  const decimals = [
    { value: 'list', name: texts.column.asInList },
    ...['0', '1', '2', '3', '4', '5', '6'].map((value) => ({
      value,
      name: texts.number(Number(value)),
    })),
  ];
  const styles = [
    { value: 'persian', name: '۱۴۰۵/۱۰/۰۴' },
    { value: 'persian_month', name: '۴ دی ۱۴۰۵' },
    { value: 'gregorian', name: '2026-12-25' },
  ] as const;
</script>

<Dialog.Root bind:open={() => true, (open) => !open && close()}>
  <!-- The keys act on the label again, not on the button that opened this. -->
  <Dialog.Content
    class="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-lg"
    onCloseAutoFocus={(event) => event.preventDefault()}
  >
    <Dialog.Header>
      <Dialog.Title>{isNew ? texts.column.newTitle : texts.column.title(name)}</Dialog.Title>
    </Dialog.Header>
    <form class="grid gap-4" onsubmit={done}>
      {#if isNew}
        <label class="grid gap-1.5">
          <span class="text-muted-foreground text-xs">{texts.column.name}</span>
          <Input dir="auto" bind:value={typed} />
        </label>
        {#if nameError}
          <p class="text-destructive">{nameError}</p>
        {/if}
      {:else if !isToday}
        <Choice
          label={texts.column.showAs}
          value={draft.show ?? 'text'}
          options={shows}
          onchange={(show) => (draft.show = show)}
        />
        {#if (draft.show ?? 'text') === 'text' || draft.show === 'number'}
          <Choice
            label={texts.column.digits}
            value={draft.persian_digits ? 'persian' : 'latin'}
            options={digits}
            onchange={(chosen) => (draft.persian_digits = chosen === 'persian')}
          />
        {/if}
        {#if draft.show === 'number'}
          <Choice
            label={texts.column.decimals}
            value={draft.decimals === undefined ? 'list' : String(draft.decimals)}
            options={decimals}
            onchange={(chosen) =>
              (draft.decimals = chosen === 'list' ? undefined : Number(chosen))}
          />
          <label class="flex items-center justify-between gap-2">
            {texts.column.thousands(draft.persian_digits ?? false)}
            <Switch bind:checked={() => draft.thousands ?? false, (on) => (draft.thousands = on)} />
          </label>
        {/if}
      {/if}

      {#if isToday || draft.show === 'date'}
        <Choice
          label={texts.column.dateStyle}
          value={draft.style ?? 'persian'}
          options={styles}
          onchange={(style) => (draft.style = style)}
        />
      {/if}

      {#if !isToday}
        <div class="grid gap-1.5">
          <label class="grid gap-1.5">
            <span class="text-muted-foreground text-xs">
              {#if inList}
                {texts.column.formula}
              {:else if isNew && list.hasList}
                {texts.column.newFormula}
              {:else}
                {texts.column.ownFormula}
              {/if}
            </span>
            <Input
              bind:ref={field}
              class="font-mono"
              dir="ltr"
              spellcheck={false}
              bind:value={() => draft.formula ?? '', (formula) => (draft.formula = formula)}
            />
          </label>
          <InsertColumns {field} names={usable} onchange={(formula) => (draft.formula = formula)} />
          {#if calculated && !draft.formula?.trim()}
            <p class="text-destructive">{texts.column.removes}</p>
          {/if}
        </div>
      {/if}

      {#if preview}
        <!-- A long value or message goes below, so that the words stay whole. -->
        <div
          data-preview
          class="bg-muted flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-lg p-3"
        >
          <span class="text-muted-foreground min-w-0 truncate">
            {inList ? texts.column.becomes(row + 1, inFile) : texts.column.new(row + 1)}
          </span>
          {#if preview.error}
            <span role="alert" class="text-destructive ms-auto text-end break-words">
              {texts.message(preview.error)}
            </span>
          {:else}
            <strong class="ms-auto text-base break-all" dir="auto">{preview.shown}</strong>
          {/if}
        </div>
      {/if}

      <Dialog.Footer>
        <Button variant="outline" onclick={close}>{texts.column.cancel}</Button>
        <Button type="submit" disabled={!ready}>{texts.column.done}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
