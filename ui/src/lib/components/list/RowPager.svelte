<!-- Under the label: which row is on it, and the rows to look at. -->
<script lang="ts">
  import PreviousIcon from '@lucide/svelte/icons/chevron-left';
  import NextIcon from '@lucide/svelte/icons/chevron-right';
  import IconButton from '$lib/components/IconButton.svelte';
  import { list, type Colour } from '$lib/list.svelte';
  import { float } from '$lib/motion.svelte';
  import { texts } from '$lib/texts';

  const count = $derived(list.values?.rows.length ?? 0);

  const colours: { colour: Colour; name: (count: number) => string; class: string }[] = [
    { colour: 'yellow', name: texts.pager.yellow, class: 'bg-warn text-warn-foreground' },
    { colour: 'red', name: texts.pager.red, class: 'bg-bad text-bad-foreground' },
  ];
</script>

<!-- The label is never mirrored, and neither is the way through the rows. -->
<div
  data-pager
  transition:float
  dir="ltr"
  class="bg-popover absolute inset-x-0 bottom-3 mx-auto flex w-fit items-center gap-1 rounded-full border p-1 text-sm shadow-md"
>
  <IconButton
    tooltip={texts.pager.previous}
    size="icon-sm"
    class="rounded-full"
    disabled={list.current === 0}
    onclick={() => (list.current -= 1)}
  >
    <PreviousIcon />
  </IconButton>
  <span dir={texts.direction} class="px-1 whitespace-nowrap tabular-nums">
    {texts.pager.row} <strong>{texts.number(list.current + 1)}</strong>
    {texts.pager.of}
    {texts.number(count)}
  </span>
  <IconButton
    tooltip={texts.pager.next}
    size="icon-sm"
    class="rounded-full"
    disabled={list.current >= count - 1}
    onclick={() => (list.current += 1)}
  >
    <NextIcon />
  </IconButton>
  {#if list.yellow.length || list.red.length}
    <div class="bg-border mx-1 h-4 w-px"></div>
    {#each colours as { colour, name, class: className } (colour)}
      {#if list[colour].length}
        <button
          data-colour={colour}
          class={[
            'animate-in zoom-in-50 fade-in-0 snappy min-w-7 rounded-md px-1.5 py-0.5 font-bold tabular-nums transition-[scale] active:scale-95',
            className,
          ]}
          title={name(list[colour].length)}
          aria-label={name(list[colour].length)}
          onclick={() => list.goToNext(colour)}
        >
          {texts.number(list[colour].length)}
        </button>
      {/if}
    {/each}
  {/if}
</div>
