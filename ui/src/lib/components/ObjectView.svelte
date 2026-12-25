<!-- One object on the label, shown with the picture that the app draws. -->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import { drawObject } from '$lib/backend';
  import { editor } from '$lib/editor.svelte';
  import type { LabelObject } from '$lib/label';
  import { list } from '$lib/list.svelte';
  import { texts } from '$lib/texts';
  import { pixelBox } from '$lib/view.svelte';

  let {
    object,
    scale,
    selected,
    lifted,
    onpointerdown,
    ondblclick,
  }: {
    object: LabelObject;
    /** Pixels per millimetre. */
    scale: number;
    selected: boolean;
    /** Being dragged: a copy is shown in its place. */
    lifted: boolean;
    onpointerdown: (event: PointerEvent) => void;
    ondblclick: () => void;
  } = $props();

  let canvas: HTMLCanvasElement;
  const error = $derived(editor.errors[object.id]);

  // It is a text: an equal text draws nothing, so moving an object or showing
  // another row is free for most objects.
  const content = $derived(list.content(object));

  // While one picture is drawn, only the newest content waits for its turn.
  let waiting: string | undefined;
  let drawing = false;
  /** The object was removed; a picture that is still coming is not wanted. */
  let gone = false;

  $effect(() => {
    waiting = content;
    if (!drawing) draw();
  });

  // An error must not outlive its object: it would block printing.
  onDestroy(() => {
    gone = true;
    delete editor.errors[object.id];
  });

  async function draw() {
    drawing = true;
    while (waiting && !gone) {
      const next = waiting;
      waiting = undefined;
      try {
        const drawn = JSON.parse(next);
        const png = await drawObject(drawn.object, drawn.names, drawn.cells, drawn.hasList);
        const picture = await createImageBitmap(new Blob([png], { type: 'image/png' }));
        if (gone) return;
        canvas.width = picture.width;
        canvas.height = picture.height;
        canvas.getContext('2d')!.drawImage(picture, 0, 0);
        picture.close();
        delete editor.errors[object.id];
      } catch (message) {
        if (gone) return;
        canvas.width = 0;
        editor.errors[object.id] = String(message);
      }
    }
    drawing = false;
  }

  const box = $derived(pixelBox(object, scale));
  // Smaller objects lie on top, so that a frame does not hide what is in it. A
  // broken one lies above all, so that nothing covers its message.
  const layer = $derived(
    error ? 2_000_000 : 1_000_000 - Math.round(object.width_mm * object.height_mm),
  );
  // Low on the label, the message stands above the object: below it, the row
  // pager could cover it.
  const messageAbove = $derived(object.y_mm + object.height_mm / 2 > editor.label.height_mm / 2);
</script>

<!-- `after` makes thin objects easier to hit. -->
<div
  role="button"
  tabindex="-1"
  aria-label={texts.objectNames[object.type]}
  aria-pressed={selected}
  data-object={object.type}
  data-id={object.id}
  class={[
    'absolute top-0 left-0 cursor-move outline-selection after:absolute after:-inset-1',
    selected ? 'outline-[1.5px]' : 'hover:outline-1',
    lifted && 'invisible',
  ]}
  style:width="{box.width}px"
  style:height="{box.height}px"
  style:transform="translate({box.x}px, {box.y}px)"
  style:z-index={layer}
  {onpointerdown}
  {ondblclick}
>
  <canvas bind:this={canvas} class="block size-full"></canvas>
  {#if error}
    <!-- The same red in both themes, because the label is always white. -->
    <div class="absolute inset-0 border-2 border-dashed border-red-600"></div>
    <p
      dir={texts.direction}
      class={[
        'bg-popover text-destructive pointer-events-none absolute left-0 w-max max-w-56 rounded-md border px-2 py-1 text-xs shadow-sm',
        messageAbove ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
      ]}
    >
      {texts.objectError(object.type, error)}
    </p>
  {/if}
</div>
