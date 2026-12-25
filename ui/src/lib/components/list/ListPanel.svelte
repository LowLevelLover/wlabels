<!-- The list under the label, or over the whole page: its file, what can be done
     with it, and its rows. -->
<script lang="ts">
  import { untrack } from 'svelte';
  import FillIcon from '@lucide/svelte/icons/maximize-2';
  import BackIcon from '@lucide/svelte/icons/minimize-2';
  import AddIcon from '@lucide/svelte/icons/plus';
  import RemoveIcon from '@lucide/svelte/icons/unlink';
  import CloseIcon from '@lucide/svelte/icons/x';
  import IconButton from '$lib/components/IconButton.svelte';
  import { Button } from '$lib/components/ui/button';
  import * as Select from '$lib/components/ui/select';
  import { editor } from '$lib/editor.svelte';
  import { files, leaveField } from '$lib/files.svelte';
  import { list } from '$lib/list.svelte';
  import { rise, smooth, still } from '$lib/motion.svelte';
  import { texts } from '$lib/texts';
  import ListTable from './ListTable.svelte';

  /** The list never gets smaller than this, in pixels, and leaves this much of
      the label above it. */
  const SMALLEST = 140;
  const LABEL_SPACE = 200;

  const file = $derived(editor.label.list?.file);
  /** Of an Excel file: the chosen sheet, or the first one. */
  const sheet = $derived(editor.label.list?.sheet ?? editor.sheets[0]);
  /** The label has a list, but it could not be read. */
  const missing = $derived(list.hasList && editor.table.names.length === 0);

  // From under the label to the whole page, and back, the list slides.
  let section: HTMLElement;
  let full = untrack(() => list.full);
  let top = 0;

  $effect.pre(() => {
    if (list.full !== full) top = section.getBoundingClientRect().top;
  });

  $effect(() => {
    if (list.full === full) return;
    full = list.full;
    if (still()) return;
    const way = top - section.getBoundingClientRect().top;
    section.animate({ translate: [`0px ${way}px`, '0px 0px'] }, { ...smooth, composite: 'add' });
  });

  /** Where the pointer and the top edge were when the edge was taken. */
  let taken: { pointer: number; height: number } | undefined;

  function takeEdge(event: PointerEvent) {
    if (event.button !== 0) return;
    (event.currentTarget as Element).setPointerCapture(event.pointerId);
    taken = { pointer: event.clientY, height: list.height };
  }

  function moveEdge(event: PointerEvent) {
    if (!taken) return;
    const height = taken.height + taken.pointer - event.clientY;
    list.height = Math.max(SMALLEST, Math.min(height, window.innerHeight - LABEL_SPACE));
  }

  function addColumn() {
    leaveField();
    files.column = {};
  }

  function chooseSheet(name: string) {
    // The keys act on the label again.
    leaveField();
    files.chooseSheet(name);
  }
</script>

<!-- `after` is what is seen under the list while it slides down from the top. -->
<section
  data-list
  bind:this={section}
  transition:rise
  class={[
    'bg-background after:bg-background flex min-h-0 flex-col border-t after:absolute after:inset-x-0 after:top-full after:h-screen',
    list.full ? 'absolute inset-0 z-20' : 'relative shrink-0',
  ]}
  style:height={list.full ? undefined : `${list.height}px`}
>
  {#if !list.full}
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={texts.list.height}
      class="hover:bg-selection/40 active:bg-selection/40 absolute inset-x-0 -top-1 z-20 h-2 cursor-row-resize"
      onpointerdown={takeEdge}
      onpointermove={moveEdge}
      onlostpointercapture={() => (taken = undefined)}
    ></div>
  {/if}

  <div class="flex flex-wrap items-center gap-2 border-b px-3 py-2">
    <p class="flex min-w-0 items-baseline gap-2 text-sm">
      {#if file}
        <strong class="truncate" dir="auto" title={file}>{file.split('/').pop()}</strong>
        <span class="text-muted-foreground whitespace-nowrap">
          {texts.list.rows(editor.table.rows.length)}
        </span>
        {#if editor.listUnsaved}
          <span class="text-muted-foreground whitespace-nowrap">● {texts.list.notSaved}</span>
        {/if}
      {:else}
        <span class="text-muted-foreground">{texts.list.noList}</span>
      {/if}
    </p>

    {#if editor.sheets.length > 1}
      <Select.Root type="single" bind:value={() => sheet, chooseSheet}>
        <Select.Trigger aria-label={texts.list.sheet} disabled={files.busy}>
          {sheet}
        </Select.Trigger>
        <Select.Content>
          {#each editor.sheets as name (name)}
            <Select.Item value={name} label={name} />
          {/each}
        </Select.Content>
      </Select.Root>
    {/if}

    <div class="ms-auto flex flex-wrap items-center gap-2">
      {#if list.hasList}
        <Button
          variant="outline"
          disabled={missing}
          onclick={() => {
            leaveField();
            list.addRow();
          }}
        >
          <AddIcon />
          {texts.list.row}
        </Button>
      {/if}
      <Button variant="outline" disabled={missing} onclick={addColumn}>
        <AddIcon />
        {texts.list.column}
      </Button>
      {#if list.hasList}
        <Button variant="outline" disabled={files.busy} onclick={() => files.readListAgain()}>
          {texts.list.readAgain}
        </Button>
        <Button variant="outline" disabled={files.busy} onclick={() => files.changeList()}>
          {texts.list.change}
        </Button>
        <IconButton
          tooltip={texts.list.remove}
          disabled={files.busy}
          onclick={() => files.removeList()}
        >
          <RemoveIcon />
        </IconButton>
        <Button disabled={files.busy || !editor.listUnsaved} onclick={() => files.saveList()}>
          {texts.list.save}
        </Button>
      {:else}
        <Button disabled={files.busy} onclick={() => files.changeList()}>{texts.list.open}</Button>
      {/if}
      <div class="bg-border h-5 w-px"></div>
      <IconButton
        tooltip={list.full ? texts.list.back : texts.list.fill}
        onclick={() => (list.full = !list.full)}
      >
        {#if list.full}
          <BackIcon />
        {:else}
          <FillIcon />
        {/if}
      </IconButton>
      <IconButton tooltip={texts.list.close} onclick={() => list.toggle()}>
        <CloseIcon />
      </IconButton>
    </div>
  </div>

  <ListTable />
</section>
