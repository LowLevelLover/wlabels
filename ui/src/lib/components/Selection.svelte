<!-- The handles that resize the selected object. -->
<script lang="ts">
  import type { Handle } from '$lib/geometry';

  let {
    box,
    line,
    onpress,
  }: {
    /** The object on the screen, in pixels. */
    box: { x: number; y: number; width: number; height: number };
    /** The object is a straight line. */
    line: boolean;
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

  // A line has handles at its two ends only: they change its length. Its
  // thickness is set in the settings.
  const ends = $derived(box.width >= box.height ? ['w', 'e'] : ['n', 's']);
  const shown = $derived(
    handles.filter((handle) =>
      line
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

{#each shown as handle (handle.name)}
  <div
    data-handle={handle.name}
    class="border-selection pointer-events-auto absolute size-2 -translate-1/2 border bg-white after:absolute after:-inset-1"
    style:left="{frame.x + (frame.width * (handle.x + 1)) / 2}px"
    style:top="{frame.y + (frame.height * (handle.y + 1)) / 2}px"
    style:cursor={handle.cursor}
    onpointerdown={(event) => onpress(handle, event)}
    role="presentation"
  ></div>
{/each}
