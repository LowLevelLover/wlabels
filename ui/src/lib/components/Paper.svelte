<!-- The backing paper of the roll, with the labels before and after. It is
     drawn as it runs through the printer, from top to bottom, and then turned
     around the middle of the label, against the turn of the label. -->
<script lang="ts">
  import type { Rotation } from '$lib/label';
  import { texts } from '$lib/texts';
  import PrinterPicture from './PrinterPicture.svelte';

  /** Wide enough for the words and the printer, at every zoom. */
  const SMALLEST_MARGIN = 26;

  /** All sizes are in pixels. */
  let {
    x,
    y,
    rotation,
    width,
    height,
    length,
    margin,
    gap,
    corner,
  }: {
    /** The middle of the label. */
    x: number;
    y: number;
    /** How far the label is turned on the roll. */
    rotation: Rotation;
    /** The label as it lies on the roll. */
    width: number;
    height: number;
    /** How much of the roll can be seen. */
    length: number;
    /** How much wider the paper is than the label, on each side. */
    margin: number;
    /** The space between two labels. */
    gap: number;
    corner: number;
  } = $props();

  const paperMargin = $derived(Math.max(margin, SMALLEST_MARGIN));

  /** How many labels before and after are needed to fill the canvas. */
  const neighbours = $derived.by(() => {
    const step = height + gap;
    const count = step > 0 ? Math.min(Math.ceil(length / 2 / step), 50) : 0;
    const offsets = [];
    for (let number = 1; number <= count; number++) {
      offsets.push(-number * step, number * step);
    }
    return offsets;
  });

  // The top of the label leaves the printer first, so the printer is below the
  // words and its label comes out up the roll. Turned by 90 the words would
  // stand on their head, so they are written the other way round, and the
  // printer goes to their other end.
  const flipped = $derived(rotation === 90);
</script>

<div class="absolute" style:left="{x}px" style:top="{y}px" style:transform="rotate(-{rotation}deg)">
  <div
    class="bg-paper border-paper-edge absolute border-x"
    style:left="{-width / 2 - paperMargin}px"
    style:top="{-length}px"
    style:width="{width + 2 * paperMargin}px"
    style:height="{2 * length}px"
  ></div>

  {#each neighbours as offset (offset)}
    <div
      class="bg-neighbour absolute"
      style:left="{-width / 2}px"
      style:top="{offset - height / 2}px"
      style:width="{width}px"
      style:height="{height}px"
      style:border-radius="{corner}px"
    ></div>
  {/each}

  <div
    data-printer
    class="text-paper-ink absolute top-0 flex items-center gap-1.5 text-xs whitespace-nowrap"
    style:left="{width / 2 + paperMargin / 2}px"
    style:transform="translate(-50%, -50%) rotate({flipped ? 90 : -90}deg)"
  >
    {#if !flipped}<PrinterPicture />{/if}
    {texts.canvas.outOfPrinter}
    {#if flipped}<PrinterPicture mirrored />{/if}
  </div>
</div>
