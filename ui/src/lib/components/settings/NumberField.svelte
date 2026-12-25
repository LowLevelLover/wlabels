<!-- A field for a number. It takes effect when the field is left; Enter leaves it. -->
<script lang="ts">
  import { Input } from '$lib/components/ui/input';
  import { leaveField } from '$lib/files.svelte';
  import { parseNumber, showNumber } from './fields';

  let {
    label,
    value,
    min = -Infinity,
    onchange,
  }: {
    label: string;
    value: number;
    min?: number;
    onchange: (number: number) => void;
  } = $props();

  // What is in the field: the value, until the user types.
  let text = $derived(showNumber(value));

  function commit() {
    const number = parseNumber(text);
    if (number !== undefined && text !== showNumber(value)) onchange(Math.max(number, min));
    // The label may have corrected the number, or it was none: show what holds now.
    text = showNumber(value);
  }
</script>

<label class="grid gap-1.5">
  <span class="text-muted-foreground text-xs">{label}</span>
  <Input
    inputmode="decimal"
    dir="ltr"
    class="rtl:text-right"
    bind:value={text}
    onblur={commit}
    onkeydown={(event) => event.key === 'Enter' && leaveField()}
  />
</label>
