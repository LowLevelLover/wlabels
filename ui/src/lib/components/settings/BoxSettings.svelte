<!-- Where an object is on the label and how big it is. -->
<script lang="ts">
  import type { Box, LabelObject } from '$lib/label';
  import { texts } from '$lib/texts';
  import { changeObject } from './fields';
  import NumberField from './NumberField.svelte';

  let { object }: { object: LabelObject } = $props();

  const fields: [keyof Box, string][] = [
    ['x_mm', texts.settings.x],
    ['y_mm', texts.settings.y],
    ['width_mm', texts.settings.width],
    ['height_mm', texts.settings.height],
  ];
</script>

<div class="grid grid-cols-2 gap-2">
  {#each fields as [field, label] (field)}
    <NumberField
      {label}
      value={object[field]}
      onchange={(number) => changeObject(object, { [field]: number })}
    />
  {/each}
</div>
