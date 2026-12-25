<!-- What a Code 128, a QR code or an EAN-13 holds. -->
<script lang="ts">
  import InsertColumns from '$lib/components/list/InsertColumns.svelte';
  import { Input } from '$lib/components/ui/input';
  import { Switch } from '$lib/components/ui/switch';
  import { editor } from '$lib/editor.svelte';
  import type { Code128Object, Ean13Object, LabelObject, QrObject } from '$lib/label';
  import { texts } from '$lib/texts';
  import { changeObject } from './fields';

  let { object }: { object: LabelObject & (Code128Object | QrObject | Ean13Object) } = $props();

  let field = $state<HTMLInputElement | null>(null);
</script>

<label class="grid gap-1.5">
  <span class="text-muted-foreground text-xs">{texts.settings.data}</span>
  <!-- One stay in the field is one undo step. -->
  <Input
    bind:ref={field}
    dir="auto"
    value={object.data}
    onfocus={() => editor.begin()}
    oninput={(event) => changeObject(object, { data: event.currentTarget.value })}
    onblur={() => editor.end()}
  />
</label>

<InsertColumns {field} onchange={(data) => changeObject(object, { data })} />

{#if object.type !== 'qr'}
  <label class="flex items-center justify-between gap-2 text-sm">
    {texts.settings.showText}
    <Switch
      bind:checked={() => object.show_text,
      (checked) => changeObject(object, { show_text: checked })}
    />
  </label>
{/if}
