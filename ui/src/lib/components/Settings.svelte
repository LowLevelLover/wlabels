<!-- The settings of what is selected: the label, one object, a group or several. -->
<script lang="ts">
  import { editor } from '$lib/editor.svelte';
  import { texts } from '$lib/texts';
  import BarcodeSettings from './settings/BarcodeSettings.svelte';
  import BoxSettings from './settings/BoxSettings.svelte';
  import ImageSettings from './settings/ImageSettings.svelte';
  import LabelSettings from './settings/LabelSettings.svelte';
  import ObjectButtons from './settings/ObjectButtons.svelte';
  import ShapeSettings from './settings/ShapeSettings.svelte';
  import TextSettings from './settings/TextSettings.svelte';

  const selected = $derived(editor.selectedObjects);
  /** The object whose settings are shown. Not set for none or several. */
  const object = $derived(selected.length === 1 ? selected[0] : undefined);
  const title = $derived.by(() => {
    if (object) return texts.objectNames[object.type];
    const isGroup = editor.selectedUnits.length === 1;
    return isGroup ? texts.settings.group(selected.length) : texts.settings.several(selected.length);
  });
</script>

<!-- What is new in here comes up softly. -->
<aside class="*:animate-in *:fade-in-0 *:slide-in-from-bottom-2 *:snappy bg-background flex min-h-0 flex-col gap-4 overflow-y-auto border-s p-4">
  {#if selected.length === 0}
    <LabelSettings />
  {:else}
    <h2 class="text-sm font-medium">{title}</h2>
    <ObjectButtons />
  {/if}

  {#if object}
    <!-- Fresh fields for every object. -->
    {#key object.id}
      {#if editor.errors[object.id]}
        <p class="text-destructive text-sm">
          {texts.objectError(object.type, editor.errors[object.id])}
        </p>
      {/if}
      {#if object.type === 'text'}
        <TextSettings {object} />
      {:else if object.type === 'code128' || object.type === 'qr' || object.type === 'ean13'}
        <BarcodeSettings {object} />
      {:else if object.type === 'rectangle' || object.type === 'ellipse'}
        <ShapeSettings {object} />
      {:else if object.type === 'image'}
        <ImageSettings {object} />
      {/if}
      <BoxSettings {object} />
    {/key}
  {/if}
</aside>
