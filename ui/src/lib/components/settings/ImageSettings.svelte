<!-- The picture of an image object and how it becomes black and white. -->
<script lang="ts">
  import { Button } from '$lib/components/ui/button';
  import { files } from '$lib/files.svelte';
  import type { ImageObject, LabelObject } from '$lib/label';
  import { texts } from '$lib/texts';
  import Choice from './Choice.svelte';
  import { changeObject } from './fields';

  let { object }: { object: LabelObject & ImageObject } = $props();

  const styles = [
    { value: 'sharp', name: texts.settings.sharp, hint: texts.settings.sharpHint },
    { value: 'dots', name: texts.settings.dots, hint: texts.settings.dotsHint },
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
