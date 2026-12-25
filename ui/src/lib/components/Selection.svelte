<!-- The handles that resize the selected object. -->
<script lang="ts">
  import type { Handle } from '$lib/geometry';
  import type { LabelObject } from '$lib/label';
  import { glide } from '$lib/motion.svelte';
  import { pixelBox } from '$lib/view.svelte';

  let {
    object,
    scale,
    onpress,
  }: {
    object: LabelObject;
    /** Pixels per millimetre. */
    scale: number;
    onpress: (handle: Handle, event: PointerEvent) => void;
  } = $props();

  /** A side shorter than this, in pixels, is short: it has no handle in its middle. */
  const SHORT_SIDE = 24;

  const handles: (Handle & { name: string; cursor: string })[] = [
    { name: 'nw', x: -1, y: -1, cursor: 'nwse-resize' },
    { name: 'n', x: 0, y: -1, cursor: 'ns-resize' },
    { name: 'ne', x: 1, y: -1, cursor: 'nesw-resize' },
    { name: 'e', x: 1, y: 0, cursor: 'ew-resize' },
    { name: 'se', x: 1, y: 1, cursor: 'nwse-resize' },
    { name: 's', x: 0, y: 1, cursor: 'ns-resize' },
    { name: 'sw', x: -1, y: 1, cursor: 'nesw-resize' },
    { name: 'w', x: -1, y: 0, cursor: 'ew-resize' },
  ];

  /** The object on the screen, in pixels. */
  const box = $derived(pixelBox(object, scale));

  // A line has handles at its two ends only: they change its length. Its
  // thickness is set in the settings.
  const ends = $derived(box.width >= box.height ? ['w', 'e'] : ['n', 's']);
  const shown = $derived(
    handles.filter((handle) =>
      object.type === 'line'
        ? ends.includes(handle.name)
        : (handle.x !== 0 || box.width >= SHORT_SIDE) &&
          (handle.y !== 0 || box.height >= SHORT_SIDE),
    ),
  );

  // The handles lie on the object's frame. Around a small or thin object the
  // frame is bigger, so the object stays free for dragging.
  const frame = $derived.by(() => {
    const width = Math.max(box.width, SHORT_SIDE);
    const height = Math.max(box.height, SHORT_SIDE);
    const x = box.x - (width - box.width) / 2;
    const y = box.y - (height - box.height) / 2;
    return { x, y, width, height };
  });
</script>

<!-- The frame moves as its object does, and the handles with it. -->
<div
  class="absolute top-0 left-0"
  style:width="{frame.width}px"
  style:height="{frame.height}px"
  style:translate="{frame.x}px {frame.y}px"
  {@attach glide(() => object)}
>
  {#each shown as handle (handle.name)}
    <div
      data-handle={handle.name}
      class="animate-in zoom-in-0 snappy border-selection pointer-events-auto absolute size-2 -translate-1/2 border bg-white after:absolute after:-inset-1"
      style:left="{(handle.x + 1) * 50}%"
      style:top="{(handle.y + 1) * 50}%"
      style:cursor={handle.cursor}
      onpointerdown={(event) => onpress(handle, event)}
      role="presentation"
    ></div>
  {/each}
</div>
