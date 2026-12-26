<!-- The picture of an image object and how it becomes black and white. -->
<script lang="ts">
  import { Button } from '$lib/components/ui/button';
  import { files } from '$lib/files.svelte';
  import type { ImageObject, LabelObject } from '$lib/label';
  import { texts } from '$lib/texts';
  import Choice from './Choice.svelte';
  import { changeObject } from './fields';
  import SliderField from './SliderField.svelte';

  let { object }: { object: LabelObject & ImageObject } = $props();

  const styles = [
    { value: 'sharp', name: texts.settings.sharp, hint: texts.settings.sharpHint },
    { value: 'smooth', name: texts.settings.smooth, hint: texts.settings.smoothHint },
    { value: 'dots', name: texts.settings.dots, hint: texts.settings.dotsHint },
  ] as const;
  const dotSizes = [
    { value: 'small', name: texts.settings.small },
    { value: 'medium', name: texts.settings.medium },
    { value: 'large', name: texts.settings.large },
  ] as const;
</script>

<Button
  variant="outline"
  disabled={files.busy}
  onclick={() => files.pickPicture(({ data }) => changeObject(object, { data }))}
>
  {texts.settings.replacePicture}
</Button>

<Choice
  label={texts.settings.style}
  value={object.style}
  options={styles}
  onchange={(style) => changeObject(object, { style })}
/>

<SliderField
  label={texts.settings.lightness}
  value={object.lightness}
  min={-100}
  max={100}
  onchange={(lightness) => changeObject(object, { lightness })}
/>

{#if object.style === 'dots'}
  <SliderField
    label={texts.settings.detail}
    value={object.detail}
    min={0}
    max={100}
    onchange={(detail) => changeObject(object, { detail })}
  />

  <Choice
    label={texts.settings.dotSize}
    value={object.dot_size}
    options={dotSizes}
    onchange={(dot_size) => changeObject(object, { dot_size })}
  />
{/if}
