<!-- The label on its roll, and what the pointer does on it: dragging, resizing,
     selecting, and zooming with the wheel. -->
<script lang="ts">
  import { editor } from '$lib/editor.svelte';
  import { leaveField } from '$lib/files.svelte';
  import { isSideways, type Handle } from '$lib/geometry';
  import { bandGesture, live, moveGesture, resizeGesture, type Gesture } from '$lib/gestures.svelte';
  import type { LabelObject } from '$lib/label';
  import { pixelBox, snapToPixel, view } from '$lib/view.svelte';
  import Marks from './Marks.svelte';
  import ObjectView from './ObjectView.svelte';
  import Paper from './Paper.svelte';
  import Selection from './Selection.svelte';

  /** The free space around the label when it fits the window, in pixels: across
      the roll, and along it, where the next labels are. */
  const ACROSS_SPACE = 48;
  const ALONG_SPACE = 72;
  /** How much wider the backing paper is than the label, on each side. */
  const PAPER_MARGIN_MM = 2;
  const CORNER_MM = 2;
  /** A wheel turn of this many pixels doubles the zoom. */
  const WHEEL_DOUBLE = 300;

  let main = $state<HTMLElement>();
  let labelElement = $state<HTMLElement>();
  /** The layer of the objects, and where the copies of dragged ones go. */
  let resting = $state<HTMLElement>();
  let copies = $state<HTMLElement>();
  /** The size of the canvas in the window. */
  let width = $state(0);
  let height = $state(0);

  const sideways = $derived(isSideways(editor.label));
  /** The free space beside the label and above it. */
  const space = $derived(
    sideways ? { x: ALONG_SPACE, y: ACROSS_SPACE } : { x: ACROSS_SPACE, y: ALONG_SPACE },
  );

  $effect(() => {
    // The paper is wider than the label: beside it, or above and below it.
    const paper = 2 * PAPER_MARGIN_MM;
    view.fitScale = Math.max(
      0,
      Math.min(
        (width - 2 * space.x) / (editor.label.width_mm + (sideways ? 0 : paper)),
        (height - 2 * space.y) / (editor.label.height_mm + (sideways ? paper : 0)),
      ),
    );
  });
  /** Pixels per millimetre. */
  const scale = $derived(view.scale);

  const labelWidth = $derived(snapToPixel(editor.label.width_mm * scale));
  const labelHeight = $derived(snapToPixel(editor.label.height_mm * scale));
  // Zoomed in, the label is bigger than the canvas, which then scrolls.
  const contentWidth = $derived(Math.max(width, labelWidth + 2 * space.x));
  const contentHeight = $derived(Math.max(height, labelHeight + 2 * space.y));
  const left = $derived(snapToPixel((contentWidth - labelWidth) / 2));
  const top = $derived(snapToPixel((contentHeight - labelHeight) / 2));
  const margin = $derived(PAPER_MARGIN_MM * scale);
  const corner = $derived(CORNER_MM * scale);

  /** The one selected object, which has resize handles. */
  const single = $derived(
    editor.selected.length === 1 ? editor.selectedObjects[0] : undefined,
  );

  // When the zoom changes, one point of the label stays where it is: the one
  // under the pointer for the wheel, else the one in the middle.
  let pointer: { x: number; y: number } | undefined;
  let shown = { scale: 0, left: 0, top: 0 };
  let scrolled = { left: 0, top: 0 };

  $effect.pre(() => {
    if (scale !== shown.scale && main) {
      scrolled = { left: main.scrollLeft, top: main.scrollTop };
    }
  });

  $effect(() => {
    if (main && shown.scale && scale !== shown.scale) {
      const at = pointer ?? { x: main.clientWidth / 2, y: main.clientHeight / 2 };
      const factor = scale / shown.scale;
      main.scrollLeft = left + (scrolled.left + at.x - shown.left) * factor - at.x;
      main.scrollTop = top + (scrolled.top + at.y - shown.top) * factor - at.y;
      pointer = undefined;
    }
    shown = { scale, left, top };
  });

  function wheel(event: WheelEvent) {
    if (!event.ctrlKey) return;
    event.preventDefault();
    if (gesture) return;
    const box = main!.getBoundingClientRect();
    pointer = { x: event.clientX - box.left, y: event.clientY - box.top };
    view.zoomBy(2 ** (-event.deltaY / WHEEL_DOUBLE));
  }

  // The dragged objects are shown as copies, picture and all, in a layer that
  // moves as a whole. The originals stay where they are, hidden.
  $effect(() => {
    copies?.replaceChildren(...live.lifted.map(copyOf));
  });

  function copyOf(id: number): Node {
    const original = resting!.querySelector(`[data-id="${id}"]`)!;
    const copy = original.cloneNode(true) as HTMLElement;
    copy.classList.remove('invisible');
    const picture = original.querySelector('canvas')!;
    // An object with an error has no picture.
    if (picture.width) copy.querySelector('canvas')!.getContext('2d')!.drawImage(picture, 0, 0);
    return copy;
  }

  let gesture: Gesture | undefined;
  /** Where the pointer was pressed, in millimetres on the label. */
  let pressedAt = { x: 0, y: 0 };

  function onLabel(event: PointerEvent) {
    const box = labelElement!.getBoundingClientRect();
    return { x: (event.clientX - box.left) / scale, y: (event.clientY - box.top) / scale };
  }

  /** What every press does first. */
  function grab(event: PointerEvent) {
    event.stopPropagation();
    event.preventDefault();
    // A field that is being typed in takes its value before anything changes.
    leaveField();
    pressedAt = onLabel(event);
    live.pressed = true;
  }

  function pressBackground(event: PointerEvent) {
    // A press on the canvas element itself is a press on its scroll bar.
    if (event.button !== 0 || event.target === main) return;
    grab(event);
    gesture = bandGesture(pressedAt.x, pressedAt.y, event.shiftKey);
  }

  function press(object: LabelObject, event: PointerEvent) {
    if (event.button !== 0) return;
    grab(event);
    if (event.shiftKey) {
      editor.toggle(object.id);
    } else if (!editor.selected.includes(object.id)) {
      editor.select([object.id]);
    }
    if (editor.selected.includes(object.id)) gesture = moveGesture(object.id, event.shiftKey);
  }

  function pressHandle(handle: Handle, event: PointerEvent) {
    if (event.button !== 0) return;
    grab(event);
    gesture = resizeGesture(single!, handle);
  }

  function move(event: PointerEvent) {
    if (!gesture) return;
    // The button was let go where the window did not see it.
    if (!(event.buttons & 1)) return finish();
    const at = onLabel(event);
    gesture.move(at.x - pressedAt.x, at.y - pressedAt.y, event);
  }

  /** Also when the window loses the pointer. */
  function finish() {
    gesture?.finish();
    gesture = undefined;
    live.pressed = false;
  }

  function keyDuringGesture(event: KeyboardEvent) {
    if (!gesture) return;
    // Keys wait until the pointer is let go, so nothing changes under it.
    event.preventDefault();
    if (event.key !== 'Escape') return;
    gesture.cancel();
    gesture = undefined;
    live.pressed = false;
  }

  function editText(object: LabelObject) {
    if (object.type !== 'text') return;
    editor.select([object.id]);
    editor.focusText = true;
  }
</script>

<svelte:window
  onpointermove={move}
  onpointerup={finish}
  onpointercancel={finish}
  onblur={finish}
  onkeydowncapture={keyDuringGesture}
/>

<!-- The label is never mirrored: x runs from the left. -->
<main
  dir="ltr"
  class={['bg-desk min-h-0 overflow-auto', live.lifted.length > 0 && 'cursor-move']}
  bind:this={main}
  bind:clientWidth={width}
  bind:clientHeight={height}
  onpointerdown={pressBackground}
  onwheel={wheel}
>
  {#if scale > 0}
    <div
      class="relative overflow-hidden"
      style:width="{contentWidth}px"
      style:height="{contentHeight}px"
    >
      <Paper
        x={left + labelWidth / 2}
        y={top + labelHeight / 2}
        rotation={editor.label.rotation ?? 0}
        width={sideways ? labelHeight : labelWidth}
        height={sideways ? labelWidth : labelHeight}
        length={sideways ? contentWidth : contentHeight}
        {margin}
        gap={editor.label.gap_mm * scale}
        {corner}
      />

      <div
        data-label
        bind:this={labelElement}
        class="absolute isolate bg-white shadow-md"
        style:left="{left}px"
        style:top="{top}px"
        style:width="{labelWidth}px"
        style:height="{labelHeight}px"
        style:border-radius="{corner}px"
      >
        <!-- Two layers, so that a drag paints nothing again: the objects rest
             in one, and the copies of the dragged ones move in the other. -->
        <div
          bind:this={resting}
          class={[
            'absolute inset-0 will-change-transform',
            live.lifted.length > 0 && 'pointer-events-none',
          ]}
        >
          {#each editor.label.objects as object (object.id)}
            <ObjectView
              {object}
              {scale}
              selected={editor.selected.includes(object.id)}
              lifted={live.lifted.includes(object.id)}
              onpointerdown={(event) => press(object, event)}
              ondblclick={() => editText(object)}
            />
          {/each}
        </div>
        <div
          class="pointer-events-none absolute inset-0 will-change-transform"
          style:transform="translate({snapToPixel(live.offset.x * scale)}px, {snapToPixel(
            live.offset.y * scale,
          )}px)"
        >
          <div bind:this={copies}></div>
          {#if single}
            <Selection
              box={pixelBox(single, scale)}
              line={single.type === 'line'}
              onpress={pressHandle}
            />
          {/if}
        </div>

        <Marks {scale} />
      </div>
    </div>
  {/if}
</main>
