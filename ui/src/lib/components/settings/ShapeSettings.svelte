<!-- The outline of a rectangle or an ellipse. -->
<script lang="ts">
  import { Switch } from '$lib/components/ui/switch';
  import type { EllipseObject, LabelObject, RectangleObject } from '$lib/label';
  import { texts } from '$lib/texts';
  import { changeObject } from './fields';
  import NumberField from './NumberField.svelte';

  let { object }: { object: LabelObject & (RectangleObject | EllipseObject) } = $props();
</script>

<label class="flex items-center justify-between gap-2 text-sm">
  {texts.settings.filled}
  <Switch
    bind:checked={() => object.filled, (checked) => changeObject(object, { filled: checked })}
  />
</label>

<div class="grid grid-cols-2 gap-2">
  <NumberField
    label={texts.settings.line}
    value={object.line_mm}
    min={0.1}
    onchange={(number) => changeObject(object, { line_mm: number })}
  />
  {#if object.type === 'rectangle'}
    <NumberField
      label={texts.settings.corner}
      value={object.corner_mm}
      min={0}
      onchange={(number) => changeObject(object, { corner_mm: number })}
    />
  {/if}
</div>
