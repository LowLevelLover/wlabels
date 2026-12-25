<!-- The picture of the label for one row, with what is wrong with it. -->
<script lang="ts">
  import type { Problem } from '$lib/backend';
  import { editor } from '$lib/editor.svelte';
  import { list, type Colour } from '$lib/list.svelte';
  import { texts } from '$lib/texts';
  import { pixelBox } from '$lib/view.svelte';

  let {
    row,
    colour,
    badCopies,
    scale,
    picture,
    onshow,
  }: {
    /** Counted from 0. */
    row: number;
    colour: Colour | undefined;
    badCopies: boolean;
    /** Pixels per millimetre. */
    scale: number;
    /** The address of the picture of an object with this content. */
    picture: (content: string) => Promise<string>;
    onshow: (row: number) => void;
  } = $props();

  const problems = $derived(list.problems[row] ?? []);

  /** The columns that the object takes its value from, or else what it is. */
  function nameOf(index: number): string {
    const object = editor.label.objects[index];
    return list.drawnWith(object, row).names.join(', ') || texts.print.theObject(object.type);
  }

  /** One decimal is enough for a font size. */
  const size = (points: number) => Math.round(points * 10) / 10;

  function reason(problem: Problem): string {
    const object = editor.label.objects[problem.object];
    switch (problem.kind) {
      case 'broken':
        return texts.objectError(object.type, problem.message);
      case 'smaller':
        return texts.print.smaller(
          nameOf(problem.object),
          size(problem.from_pt),
          size(problem.to_pt),
        );
      case 'overlaps': {
        const other = editor.label.objects[problem.other];
        return texts.print.overlaps(
          nameOf(problem.object),
          other.type === 'text' ? nameOf(problem.other) : texts.print.theObject(other.type),
        );
      }
      case 'empty':
        return texts.print.empty(problem.column);
    }
  }

  // What stops the print comes first.
  const reasons = $derived([
    ...(badCopies ? [texts.print.badCopies(row + 1)] : []),
    ...problems.filter((problem) => problem.kind === 'broken').map(reason),
    ...problems.filter((problem) => problem.kind !== 'broken').map(reason),
  ]);

  const place = (index: number) => pixelBox(editor.label.objects[index], scale);
</script>

<button
  type="button"
  data-card={row + 1}
  data-colour={colour}
  title={reasons.join('\n') || texts.print.showRow(row + 1)}
  class={[
    'animate-in fade-in-0 zoom-in-95 snappy flex min-w-0 flex-col items-center gap-2 overflow-hidden rounded-xl border-2 p-2 transition-[scale,background-color,border-color] active:scale-98',
    colour === 'red' && 'border-destructive bg-bad/40',
    colour === 'yellow' && 'bg-warn/30 border-amber-500',
    !colour && 'bg-background',
  ]}
  onclick={() => onshow(row)}
>
  <!-- The label is never mirrored, and it is white in both themes. -->
  <span
    dir="ltr"
    class="relative block shrink-0 overflow-hidden rounded-sm bg-white"
    style:width="{editor.label.width_mm * scale}px"
    style:height="{editor.label.height_mm * scale}px"
  >
    {#each editor.label.objects as object, index (object.id)}
      {const box = $derived(place(index))}
      {#await picture(list.content(object, row)) then url}
        <img
          src={url}
          alt=""
          class="absolute max-w-none"
          style:left="{box.x}px"
          style:top="{box.y}px"
          style:width="{box.width}px"
          style:height="{box.height}px"
        />
      {:catch}
        <!-- Its place is marked as broken below. -->
      {/await}
    {/each}
    {#each problems as problem, i (i)}
      {const box = $derived(place(problem.object))}
      <span
        class={[
          'absolute block border-2 border-dashed',
          problem.kind === 'broken'
            ? 'border-red-600 bg-[repeating-linear-gradient(45deg,transparent_0_6px,rgb(220_38_38/0.2)_6px_12px)]'
            : 'border-amber-500',
        ]}
        style:left="{box.x}px"
        style:top="{box.y}px"
        style:width="{box.width}px"
        style:height="{box.height}px"
      ></span>
    {/each}
  </span>
  <span class="flex w-full items-start gap-2 text-start">
    <span
      class={[
        'rounded-md px-2 text-xs leading-5 tabular-nums',
        colour === 'red' && 'bg-bad text-bad-foreground',
        colour === 'yellow' && 'bg-warn text-warn-foreground',
        !colour && 'bg-muted',
      ]}
    >
      {texts.number(row + 1)}
    </span>
    <span
      class={[
        'min-w-0 text-xs leading-5 break-words',
        colour === 'red' && 'text-destructive',
      ]}
    >
      {#each reasons as text, i (i)}
        <span class="block">{text}</span>
      {/each}
    </span>
  </span>
</button>
