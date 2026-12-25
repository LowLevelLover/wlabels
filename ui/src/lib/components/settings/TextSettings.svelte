<!-- The words of a text object and how they look. -->
<script lang="ts">
  import TopIcon from '@lucide/svelte/icons/align-vertical-justify-start';
  import MiddleIcon from '@lucide/svelte/icons/align-vertical-justify-center';
  import BottomIcon from '@lucide/svelte/icons/align-vertical-justify-end';
  import LeftIcon from '@lucide/svelte/icons/text-align-start';
  import CenterIcon from '@lucide/svelte/icons/text-align-center';
  import RightIcon from '@lucide/svelte/icons/text-align-end';
  import { Textarea } from '$lib/components/ui/textarea';
  import InsertColumns from '$lib/components/list/InsertColumns.svelte';
  import { editor } from '$lib/editor.svelte';
  import type { LabelObject, TextObject } from '$lib/label';
  import { texts } from '$lib/texts';
  import Choice from './Choice.svelte';
  import { changeObject, leftToRight } from './fields';
  import FontPicker from './FontPicker.svelte';
  import NumberField from './NumberField.svelte';

  let { object }: { object: LabelObject & TextObject } = $props();

  let field = $state<HTMLTextAreaElement | null>(null);

  // A double click on the object, or adding it, puts the cursor here.
  $effect(() => {
    if (editor.focusText && field) {
      field.focus();
      field.select();
      editor.focusText = false;
    }
  });

  const weights = [
    { value: '400', name: texts.settings.regular },
    { value: '700', name: texts.settings.bold, class: 'font-bold' },
  ];
  const alignments = [
    { value: 'automatic', name: texts.settings.automatic, hint: texts.settings.automaticHint },
    ...leftToRight([
      { value: 'left' as const, name: texts.settings.left, Icon: LeftIcon },
      { value: 'center' as const, name: texts.settings.center, Icon: CenterIcon },
      { value: 'right' as const, name: texts.settings.right, Icon: RightIcon },
    ]),
  ] as const;
  const verticalAlignments = [
    { value: 'top', name: texts.settings.top, Icon: TopIcon },
    { value: 'middle', name: texts.settings.middle, Icon: MiddleIcon },
    { value: 'bottom', name: texts.settings.bottom, Icon: BottomIcon },
  ] as const;
</script>

<label class="grid gap-1.5">
  <span class="text-muted-foreground text-xs">{texts.settings.text}</span>
  <!-- One stay in the field is one undo step. -->
  <Textarea
    bind:ref={field}
    dir="auto"
    value={object.text}
    onfocus={() => editor.begin()}
    oninput={(event) => changeObject(object, { text: event.currentTarget.value })}
    onblur={() => editor.end()}
  />
</label>

<InsertColumns {field} onchange={(text) => changeObject(object, { text })} />

<FontPicker value={object.font} onchange={(font) => changeObject(object, { font })} />

<div class="grid grid-cols-2 items-end gap-2">
  <NumberField
    label={texts.settings.size}
    value={object.size_pt}
    min={1}
    onchange={(number) => changeObject(object, { size_pt: number })}
  />
  <!-- Another weight from a file stays until one of these is chosen. -->
  <Choice
    value={String(object.weight)}
    options={weights}
    onchange={(weight) => changeObject(object, { weight: Number(weight) })}
  />
</div>

<Choice
  label={texts.settings.textAlign}
  value={object.align ?? 'automatic'}
  options={alignments}
  onchange={(align) =>
    changeObject(object, { align: align === 'automatic' ? undefined : align })}
/>

<Choice
  label={texts.settings.verticalAlign}
  value={object.vertical_align}
  options={verticalAlignments}
  onchange={(vertical_align) => changeObject(object, { vertical_align })}
/>
