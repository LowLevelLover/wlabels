<!-- One object on the label, shown with the picture that the app draws. -->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import { drawObject, toFileObject } from '$lib/backend';
  import { editor } from '$lib/editor.svelte';
  import type { LabelObject } from '$lib/label';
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

  // Everything the picture depends on, without the position. It is a text:
  // an equal text draws nothing, so moving an object is free.
  const content = $derived(JSON.stringify({ ...toFileObject(object), x_mm: 0, y_mm: 0 }));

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
        const png = await drawObject(JSON.parse(next));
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
  // Smaller objects lie on top, so that a frame does not hide what is in it.
  const layer = $derived(1_000_000 - Math.round(object.width_mm * object.height_mm));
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
      class="bg-popover text-destructive pointer-events-none absolute start-0 top-full mt-1.5 w-max max-w-56 rounded-md border px-2 py-1 text-xs shadow-sm"
    >
      {texts.objectError(object.type, error)}
    </p>
  {/if}
</div>
