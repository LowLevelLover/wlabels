<!-- The size of the label, shown when nothing is selected. -->
<script lang="ts">
  import TurnIcon from '@lucide/svelte/icons/rotate-cw-square';
  import { rotateLabel } from '$lib/actions';
  import { Button } from '$lib/components/ui/button';
  import { editor } from '$lib/editor.svelte';
  import { leaveField } from '$lib/files.svelte';
  import { texts } from '$lib/texts';
  import NumberField from './NumberField.svelte';

  function turn() {
    // A size that is still being typed is taken first.
    leaveField();
    rotateLabel();
  }
</script>

<h2 class="text-sm font-medium">{texts.settings.label}</h2>
<div class="grid grid-cols-2 gap-2">
  <NumberField
    label={texts.settings.width}
    value={editor.label.width_mm}
    onchange={(number) => editor.change((label) => (label.width_mm = number))}
  />
  <NumberField
    label={texts.settings.height}
    value={editor.label.height_mm}
    onchange={(number) => editor.change((label) => (label.height_mm = number))}
  />
  <NumberField
    label={texts.settings.gap}
    value={editor.label.gap_mm}
    onchange={(number) => editor.change((label) => (label.gap_mm = number))}
  />
</div>
<Button variant="outline" onclick={turn}>
  <TurnIcon />
  {texts.settings.turnLabel}
</Button>
