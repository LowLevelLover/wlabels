<!-- The chosen rows as pictures of their labels. Only the cards in view exist. -->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import { drawObject } from '$lib/backend';
  import { editor } from '$lib/editor.svelte';
  import { list } from '$lib/list.svelte';
  import { texts } from '$lib/texts';
  import { halvingsAt } from '$lib/view.svelte';
  import { visibleRange } from '$lib/visible-range';
  import LabelCard from './LabelCard.svelte';
  import Choice from './settings/Choice.svelte';

  /** The biggest picture of a label, in pixels. */
  const PICTURE_WIDTH = 260;
  const PICTURE_HEIGHT = 280;
  /** The border and padding of a card, on each side. */
  const FRAME = 10;
  /** The room under the picture for the row number. */
  const CAPTION_HEIGHT = 28;
  /** The room under the picture when there are also reasons to read. */
  const REASONS_HEIGHT = 100;
  const GAP = 16;

  let {
    rows,
    badCopies,
    onshow,
  }: {
    /** Counted from 0. */
    rows: number[];
    /** The rows whose number of copies is not a whole number. */
    badCopies: Set<number>;
    onshow: (row: number) => void;
  } = $props();

  // The label cannot change while the dialog is open.
  const { width_mm, height_mm } = editor.label;
  /** Pixels per millimetre. */
  const scale = Math.min(PICTURE_WIDTH / width_mm, PICTURE_HEIGHT / height_mm);
  const cardWidth = PICTURE_WIDTH + 2 * FRAME;

  const colourOf = (row: number) => (badCopies.has(row) ? 'red' : list.colour(row));
  let filter = $state<'all' | 'problems'>('all');
  const withProblems = $derived(rows.filter((row) => colourOf(row) !== undefined));
  const hasProblems = $derived(withProblems.length > 0);
  const red = $derived(withProblems.filter((row) => colourOf(row) === 'red').length);
  const yellow = $derived(withProblems.length - red);
  // Without a problem there are no buttons to go back with, so all rows show.
  const shown = $derived(filter === 'problems' && hasProblems ? withProblems : rows);
  // All cards are equally high, so the scrolling stays simple.
  const captionHeight = $derived(hasProblems ? REASONS_HEIGHT : CAPTION_HEIGHT);
  const cardHeight = $derived(Math.ceil(height_mm * scale) + captionHeight + 2 * FRAME);

  let scroller = $state<HTMLElement>();
  let scrolled = $state(0);
  let width = $state(0);
  let height = $state(0);
  const across = $derived(Math.max(1, Math.floor((width + GAP) / (cardWidth + GAP))));
  const down = $derived(Math.ceil(shown.length / across));
  const range = $derived(visibleRange(scrolled, height, cardHeight + GAP, down, 1));
  const visible = $derived(shown.slice(range.first * across, range.end * across));

  /** The pictures of objects by their content, so that an object that is the
      same on many cards is drawn once. */
  const pictures = new Map<string, Promise<string>>();

  function picture(content: string): Promise<string> {
    let url = pictures.get(content);
    if (!url) {
      const { object, names, cells, hasList } = JSON.parse(content);
      url = drawObject(object, names, cells, hasList, halvingsAt(scale)).then((png) =>
        URL.createObjectURL(new Blob([png], { type: 'image/png' })),
      );
      pictures.set(content, url);
    }
    return url;
  }

  onDestroy(() => {
    // An object that cannot be drawn has no picture to free.
    for (const url of pictures.values()) url.then(URL.revokeObjectURL, () => {});
  });

  const filters = $derived([
    { value: 'all' as const, name: texts.print.filterAll(rows.length) },
    { value: 'problems' as const, name: texts.print.filterProblems(withProblems.length) },
  ]);
</script>

<div class="bg-muted flex min-w-0 flex-1 flex-col">
  <!-- The room at the end is for the button that closes the dialog. It stays
       as high without problems, so the cards do not move when one is found. -->
  <div class="flex min-h-16 flex-wrap items-center justify-between gap-2 p-4 pe-14">
    {#if hasProblems}
      <Choice
        value={filter}
        options={filters}
        onchange={(chosen) => {
          filter = chosen;
          scroller!.scrollTop = 0;
        }}
      />
      <div class="flex items-center gap-2">
        {#if red > 0}
          <span class="bg-bad text-bad-foreground rounded-md px-2 py-0.5">{texts.number(red)}</span>
          {texts.print.mustBeFixed}
        {/if}
        {#if yellow > 0}
          <span class="bg-warn text-warn-foreground ms-2 rounded-md px-2 py-0.5">{texts.number(yellow)}</span>
          {texts.print.pleaseLook}
        {/if}
      </div>
    {/if}
  </div>
  <div
    class="min-h-0 flex-1 overflow-y-auto px-4 pb-4"
    bind:this={scroller}
    bind:clientHeight={height}
    onscroll={() => (scrolled = scroller!.scrollTop)}
  >
    <div class="relative" bind:clientWidth={width} style:height="{down * (cardHeight + GAP)}px">
      <div
        class="absolute inset-x-0 grid justify-center"
        style:top="{range.first * (cardHeight + GAP)}px"
        style:grid-template-columns="repeat({across}, {cardWidth}px)"
        style:grid-auto-rows="{cardHeight}px"
        style:gap="{GAP}px"
      >
        {#each visible as row (row)}
          <LabelCard
            {row}
            colour={colourOf(row)}
            badCopies={badCopies.has(row)}
            {scale}
            {picture}
            {onshow}
          />
        {/each}
      </div>
    </div>
  </div>
</div>
