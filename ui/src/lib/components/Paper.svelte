<!-- The backing paper of the roll. It is drawn as it runs through the printer,
     from top to bottom, and then turned around the middle of the label, against
     the turn of the label. -->
<script lang="ts">
  import { fade } from 'svelte/transition';
  import type { Rotation } from '$lib/label';
  import { still } from '$lib/motion.svelte';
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
    length,
    margin,
  }: {
    /** The middle of the label. */
    x: number;
    y: number;
    /** How far the label is turned on the roll. */
    rotation: Rotation;
    /** Of the label, across the roll. */
    width: number;
    /** How much of the roll is drawn. */
    length: number;
    /** How much wider the paper is than the label, on each side. */
    margin: number;
  } = $props();

  const paperMargin = $derived(Math.max(margin, SMALLEST_MARGIN));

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
    style:top="{-length / 2}px"
    style:width="{width + 2 * paperMargin}px"
    style:height="{length}px"
  ></div>

  <!-- Written the other way round, it is another one that comes up. -->
  {#key flipped}
    <div
      data-printer
      class="text-paper-ink absolute top-0 flex items-center gap-1.5 text-xs whitespace-nowrap"
      style:left="{width / 2 + paperMargin / 2}px"
      style:transform="translate(-50%, -50%) rotate({flipped ? 90 : -90}deg)"
      in:fade={{ duration: still() ? 0 : 400 }}
    >
      {#if !flipped}<PrinterPicture />{/if}
      {texts.canvas.outOfPrinter}
      {#if flipped}<PrinterPicture mirrored />{/if}
    </div>
  {/key}
</div>
