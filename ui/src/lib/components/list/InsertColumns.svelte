<!-- The buttons that put a column, as {name}, into a field. -->
<script lang="ts">
  import SettingsIcon from '@lucide/svelte/icons/settings';
  import { files, leaveField } from '$lib/files.svelte';
  import { list } from '$lib/list.svelte';
  import { texts } from '$lib/texts';

  let {
    field,
    onchange,
    names,
  }: {
    field: HTMLInputElement | HTMLTextAreaElement | null;
    onchange: (value: string) => void;
    /** For a formula: only these, without a title and without settings. */
    names?: string[];
  } = $props();

  const shown = $derived(names ?? list.values?.names ?? []);

  /** At the cursor, over what is selected. */
  function insert(name: string) {
    const input = field!;
    input.setRangeText(`{${name}}`, input.selectionStart!, input.selectionEnd!, 'end');
    onchange(input.value);
  }

  function openSettings(name: string) {
    leaveField();
    files.column = { name };
  }
</script>

<div class="grid gap-1.5">
  {#if !names}
    <span class="text-muted-foreground text-xs">
      {list.hasList ? texts.insert.fromList : texts.insert.other}
    </span>
  {/if}
  <div class="flex flex-wrap gap-1.5">
    {#each shown as name (name)}
      <div class="bg-column-soft text-column border-column/25 snappy flex max-w-full rounded-md border transition-[scale] active:scale-95">
        <!-- The press keeps the focus where it is: in the field, to type on, or
             on the label. -->
        <button
          type="button"
          class="hover:bg-column/10 truncate rounded-md px-2 py-0.5 text-sm"
          dir="auto"
          aria-label={texts.insert.value(name)}
          onmousedown={(event) => event.preventDefault()}
          onclick={() => insert(name)}
        >
          {name}
        </button>
        {#if !names}
          <button
            type="button"
            class="hover:bg-column/10 rounded-md ps-1 pe-1.5 opacity-70"
            title={texts.list.settings(name)}
            aria-label={texts.list.settings(name)}
            onclick={() => openSettings(name)}
          >
            <SettingsIcon class="size-3.5" />
          </button>
        {/if}
      </div>
    {/each}
  </div>
</div>
