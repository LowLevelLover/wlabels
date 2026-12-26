<!-- The label on its roll, and what the pointer does on it: dragging, resizing,
     selecting, and zooming with the wheel. Also how the label moves as a whole:
     it turns, zooms, and makes room for the label of another row. -->
<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { editor } from '$lib/editor.svelte';
  import { leaveField } from '$lib/files.svelte';
  import { isSideways, type Handle } from '$lib/geometry';
  import { bandGesture, live, moveGesture, resizeGesture, type Gesture } from '$lib/gestures.svelte';
  import type { LabelObject } from '$lib/label';
  import { list } from '$lib/list.svelte';
  import { comeUp, fadeAway, Movable, pictures, quick, smooth, still } from '$lib/motion.svelte';
  import { labelPicture, smeared, type Way } from '$lib/smear';
  import { snapToPixel, view } from '$lib/view.svelte';
  import GroupFrame from './GroupFrame.svelte';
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
  /** Rows that follow each other faster than this, in milliseconds, are shown
      without a movement: the key is being held down. */
  const FAST_ROWS = 150;

  let main = $state<HTMLElement>();
  let labelElement = $state<HTMLElement>();
  /** The layer of the objects, and where the copies of dragged ones go. */
  let resting = $state<HTMLElement>();
  let copies = $state<HTMLElement>();
  /** The pictures of removed objects, while they fade. */
  let removed = $state<HTMLElement>();
  /** The element of `sheet`, which `morph()` needs. */
  let sheetElement = $state<HTMLElement>();
  /** What lies over the label only while it moves. */
  let passing = $state<HTMLElement>();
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

  /** From one label on the roll to the next. */
  const step = $derived(
    (sideways ? labelWidth : labelHeight) + snapToPixel(editor.label.gap_mm * scale),
  );
  /** Enough to fill the corners too, while the label turns or is still bigger. */
  const rollLength = $derived(2 * Math.hypot(contentWidth, contentHeight));
  /** The labels before (-1, -2, ...) and after on the roll. */
  const neighbours = $derived.by(() => {
    const count = Math.min(Math.ceil(rollLength / 2 / step), 50);
    return Array.from({ length: count }, (_, i) => [-i - 1, i + 1]).flat();
  });

  /** The one selected object, which has resize handles. */
  const single = $derived(
    editor.selected.length === 1 ? editor.selectedObjects[0] : undefined,
  );

  /** The groups that are selected as a whole. */
  const groups = $derived(editor.selectedUnits.filter((unit) => unit.length > 1));

  /** All that can be seen, and what of it runs through the printer. */
  const sheet = new Movable();
  const roll = new Movable();

  /** All that the place, the size and the turn of the label depend on. */
  const place = $derived({
    scale,
    left,
    top,
    middle: { x: left + labelWidth / 2, y: top + labelHeight / 2 },
    rotation: editor.label.rotation ?? 0,
    size: [editor.label.width_mm, editor.label.height_mm, editor.label.gap_mm].join(' '),
    steps: view.steps,
    opened: editor.opened,
  });

  // When the zoom changes, one point of the label stays where it is: the one
  // under the pointer for the wheel, else the one in the middle.
  let pointer: { x: number; y: number } | undefined;
  /** The place that is shown. Not set before the first one. */
  let shown: typeof place | undefined;
  let scrolled = { left: 0, top: 0 };

  $effect.pre(() => {
    const { size, rotation, opened } = place;
    if (!main || !shown) return;
    scrolled = { left: main.scrollLeft, top: main.scrollTop };
    if (size !== shown.size && rotation === shown.rotation && opened === shown.opened) morph();
  });

  $effect(() => {
    const before = shown;
    if (scale > 0) shown = place;
    if (!main || !before) return;

    if (scale !== before.scale) {
      const at = pointer ?? { x: main.clientWidth / 2, y: main.clientHeight / 2 };
      const factor = scale / before.scale;
      main.scrollLeft = left + (scrolled.left + at.x - before.left) * factor - at.x;
      main.scrollTop = top + (scrolled.top + at.y - before.top) * factor - at.y;
      pointer = undefined;
      endPage();
    }

    if (place.opened !== before.opened) {
      sheet.stop();
      endPage();
      if (labelElement) comeUp(labelElement, 0.94);
    } else if (place.rotation !== before.rotation || place.steps !== before.steps) {
      endPage();
      // Turned clockwise, the label has less rotation on the roll. The shorter
      // way round: -180 to 179 degrees.
      const degrees = ((place.rotation - before.rotation + 540) % 360) - 180;
      sheet.from({
        x: before.middle.x - scrolled.left - (place.middle.x - main.scrollLeft),
        y: before.middle.y - scrolled.top - (place.middle.y - main.scrollTop),
        scale: before.scale / scale,
        degrees,
      });
      hideShadow();
      // A moment later, when the pictures of the objects are turned too.
      if (degrees && passing && !still()) queueMicrotask(() => blur(pictureOfLabel(), { degrees }));
    }
  });

  let morphing: ReturnType<typeof setTimeout>;

  /** For another size of the label: all parts grow or shrink to their new
      places. See `app.css`. */
  function morph() {
    if (still()) return;
    clearTimeout(morphing);
    sheetElement?.classList.add('morph');
    morphing = setTimeout(endMorph, smooth.duration);
  }

  function endMorph() {
    clearTimeout(morphing);
    sheetElement?.classList.remove('morph');
  }

  onDestroy(() => {
    clearTimeout(morphing);
    endPage();
  });

  // Another row: the roll moves on by one label, as when it is printed.
  let row = { current: list.current, resets: list.resets };
  let rowSince = 0;

  $effect(() => {
    const before = row;
    row = { current: list.current, resets: list.resets };
    if (row.current === before.current || row.resets !== before.resets) return;
    const forward = row.current > before.current;
    untrack(() => turnPage(forward));
  });

  /** Ends the change of a row and the blur: the roll is in its place, at once. */
  function endPage() {
    passing?.replaceChildren();
    roll.stop();
  }

  /** The label has no shadow while it moves: painting it would hold up the first
      pictures of the movement. */
  function hideShadow() {
    if (!still()) labelElement?.animate({ boxShadow: ['none', 'none'] }, quick.duration);
  }

  /** What the label looks like now. */
  function pictureOfLabel() {
    return labelPicture(editor.label, CORNER_MM, [...resting!.querySelectorAll('canvas')]);
  }

  /** Lays the blur of a fast movement over the label. It is gone before the label
      stands still. */
  function blur(of: HTMLCanvasElement, way: Way) {
    const smear = smeared(of, way);
    smear.className = 'absolute';
    passing!.append(smear);
    smear
      .animate({ opacity: [0, 1, 1, 0], offset: [0, 0.15, 0.5, 1] }, { duration: 200 })
      .finished.then(() => smear.remove());
    return smear;
  }

  async function turnPage(forward: boolean) {
    const now = performance.now();
    const fast = now - rowSince < FAST_ROWS;
    rowSince = now;
    if (fast || still() || !passing) return endPage();

    // The old label lies over the new one until all of that is drawn. The roll
    // may still be moving from the last change: it goes on from there.
    const old = pictureOfLabel();
    old.className = 'absolute inset-0 size-full';
    passing.replaceChildren(old);
    await pictures();
    // It was ended early, or there is yet another row.
    if (!old.isConnected) return;

    // The next label comes from the printer, and the label before goes back
    // into it. Along the roll that is up or down; the roll itself is turned.
    const way = forward ? step : -step;
    const angle = ((editor.label.rotation ?? 0) * Math.PI) / 180;
    const x = Math.round(Math.sin(angle)) * way;
    const y = Math.round(Math.cos(angle)) * way;
    roll.from({ x, y });
    hideShadow();
    // The same way in widths and heights of the label.
    const part = { x: x / labelWidth, y: y / labelHeight };
    for (const element of [old, blur(old, part)]) element.style.translate = `${-x}px ${-y}px`;
    blur(pictureOfLabel(), part);
    // In its new place it is a label like the others there: an empty one.
    old
      .animate({ opacity: [1, 0] }, { duration: quick.duration, easing: 'ease-in-out' })
      .finished.then(() => old.remove());
  }

  // Objects that are added come up, and removed ones fade.
  const ids = $derived(editor.label.objects.map((object) => object.id).join());
  let there = { ids: untrack(() => ids), opened: editor.opened };
  let added: string[] = [];

  $effect.pre(() => {
    const before = there;
    there = { ids, opened: editor.opened };
    added = [];
    if (there.opened !== before.opened || there.ids === before.ids || still()) return;
    const [now, then] = [there, before].map((state) => state.ids.split(',').filter(Boolean));
    added = now.filter((id) => !then.includes(id));
    for (const id of then) {
      if (now.includes(id) || !removed) continue;
      const ghost = asPicture(copyOf(id));
      removed.append(ghost);
      fadeAway(ghost);
    }
  });

  $effect(() => {
    ids; // All that this waits for.
    for (const id of added.splice(0)) {
      // In a very low window there is no room to show the label.
      const element = resting?.querySelector(`[data-id="${id}"]`);
      if (element) comeUp(element);
    }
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

  function copyOf(id: number | string): HTMLElement {
    const original = resting!.querySelector(`[data-id="${id}"]`)!;
    const copy = original.cloneNode(true) as HTMLElement;
    copy.classList.remove('invisible');
    const picture = original.querySelector('canvas')!;
    // An object with an error has no picture.
    if (picture.width) copy.querySelector('canvas')!.getContext('2d')!.drawImage(picture, 0, 0);
    return copy;
  }

  /** A copy that nobody can take for the object. */
  function asPicture(copy: HTMLElement): HTMLElement {
    for (const name of ['data-object', 'data-id', 'role', 'aria-label']) copy.removeAttribute(name);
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
    // Everything has to be where it is pressed.
    sheet.stop();
    endPage();
    endMorph();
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
      editor.selectWhole(object.id);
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

  /** A double click goes to one object inside a group, and into a text. */
  function goInto(object: LabelObject) {
    const isText = object.type === 'text';
    if (!isText && object.group === undefined) return;
    editor.select([object.id]);
    editor.focusText = isText;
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
      <!-- The label is in the middle of it, and it turns around its middle. -->
      <div class="absolute inset-0" bind:this={sheetElement} {@attach sheet.attach}>
        <Paper
          x={left + labelWidth / 2}
          y={top + labelHeight / 2}
          rotation={editor.label.rotation ?? 0}
          width={sideways ? labelHeight : labelWidth}
          length={rollLength}
          {margin}
        />

        <div class="absolute inset-0" {@attach roll.attach}>
          {#each neighbours as number (number)}
            <div
              class="bg-neighbour absolute"
              style:left="{left + (sideways ? number * step : 0)}px"
              style:top="{top + (sideways ? 0 : number * step)}px"
              style:width="{labelWidth}px"
              style:height="{labelHeight}px"
              style:border-radius="{corner}px"
            ></div>
          {/each}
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
                  ondblclick={() => goInto(object)}
                />
              {/each}
            </div>
            <div class="pointer-events-none absolute inset-0" bind:this={removed}></div>
            <div
              class="pointer-events-none absolute inset-0 will-change-transform"
              style:transform="translate({snapToPixel(live.offset.x * scale)}px, {snapToPixel(
                live.offset.y * scale,
              )}px)"
            >
              <div bind:this={copies}></div>
              {#each groups as objects (objects[0].group)}
                <GroupFrame {objects} {scale} />
              {/each}
              {#if single}
                {#key single.id}
                  <Selection object={single} {scale} onpress={pressHandle} />
                {/key}
              {/if}
            </div>

            <Marks {scale} />

            <!-- The old label of a row change, and the blur. -->
            <div class="pointer-events-none absolute inset-0" bind:this={passing}></div>
          </div>
        </div>
      </div>
    </div>
  {/if}
</main>
