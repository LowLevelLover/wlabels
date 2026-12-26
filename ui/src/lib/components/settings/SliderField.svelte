<!-- A slider for a number that is found by looking. It takes effect at once. -->
<script lang="ts">
  import { Slider } from '$lib/components/ui/slider';
  import { editor } from '$lib/editor.svelte';
  import { texts } from '$lib/texts';

  let {
    label,
    value,
    min,
    max,
    onchange,
  }: {
    label: string;
    value: number;
    min: number;
    max: number;
    onchange: (number: number) => void;
  } = $props();
</script>

<div class="grid gap-1.5">
  <div class="text-muted-foreground flex justify-between text-xs">
    <span>{label}</span>
    <span dir="ltr" class="tabular-nums">{texts.number(value)}</span>
  </div>
  <!-- One pull is one undo step. -->
  <Slider
    type="single"
    aria-label={label}
    dir={texts.direction}
    {min}
    {max}
    step={5}
    {value}
    onpointerdown={(event) => event.button === 0 && editor.begin()}
    onValueChange={(number: number) => number !== value && onchange(number)}
    onValueCommit={() => editor.end()}
  />
</div>
