<!-- Where an object is on the label and how big it is. -->
<script lang="ts">
  import { Switch } from '$lib/components/ui/switch';
  import { editor } from '$lib/editor.svelte';
  import { setSize } from '$lib/geometry';
  import type { LabelObject } from '$lib/label';
  import { texts } from '$lib/texts';
  import { changeObject } from './fields';
  import NumberField from './NumberField.svelte';

  let { object }: { object: LabelObject } = $props();

  const places = [
    ['x_mm', texts.settings.x],
    ['y_mm', texts.settings.y],
  ] as const;
  const sizes = [
    ['width_mm', texts.settings.width],
    ['height_mm', texts.settings.height],
  ] as const;
</script>

<div class="grid grid-cols-2 gap-2">
  {#each places as [field, label] (field)}
    <NumberField
      {label}
      value={object[field]}
      onchange={(number) => changeObject(object, { [field]: number })}
    />
  {/each}
  {#each sizes as [field, label] (field)}
    <NumberField
      {label}
      value={object[field]}
      onchange={(number) => editor.change((label) => setSize(object, field, number, label))}
    />
  {/each}
</div>

<!-- The label file leaves out a lock that is off. -->
<label class="flex items-center justify-between gap-2 text-sm">
  {texts.settings.lockAspect}
  <Switch
    bind:checked={() => object.lock_aspect ?? false,
    (checked) => changeObject(object, { lock_aspect: checked || undefined })}
  />
</label>
