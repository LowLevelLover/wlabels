<!-- What a running gesture draws over the label: the guide lines and the
     selection rectangle. -->
<script lang="ts">
  import { fade } from 'svelte/transition';
  import { live } from '$lib/gestures.svelte';
  import { still } from '$lib/motion.svelte';
  import { snapToPixel } from '$lib/view.svelte';

  /** `scale` is in pixels per millimetre. */
  let { scale }: { scale: number } = $props();
</script>

<!-- The guide lines always exist, three for each direction: a box has a start, a
     middle and an end. Nothing is added, removed or painted during a drag, as
     that makes the window slow. They only move and become visible. -->
{#each [0, 1, 2] as i}
  {const line = $derived(live.guides.x[i])}
  <div
    data-guide={line === undefined ? undefined : true}
    class="bg-guide pointer-events-none absolute inset-y-0 left-0 w-px will-change-[transform,opacity]"
    style:transform="translateX({snapToPixel((line ?? 0) * scale)}px)"
    style:opacity={line === undefined ? 0 : 1}
  ></div>
{/each}
{#each [0, 1, 2] as i}
  {const line = $derived(live.guides.y[i])}
  <div
    data-guide={line === undefined ? undefined : true}
    class="bg-guide pointer-events-none absolute inset-x-0 top-0 h-px will-change-[transform,opacity]"
    style:transform="translateY({snapToPixel((line ?? 0) * scale)}px)"
    style:opacity={line === undefined ? 0 : 1}
  ></div>
{/each}
{#if live.band}
  <div
    data-band
    out:fade={{ duration: still() ? 0 : 150 }}
    class="border-selection bg-selection/10 pointer-events-none absolute border"
    style:left="{live.band.x_mm * scale}px"
    style:top="{live.band.y_mm * scale}px"
    style:width="{live.band.width_mm * scale}px"
    style:height="{live.band.height_mm * scale}px"
  ></div>
{/if}
