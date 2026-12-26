<!-- The tools that add objects: big buttons with the names. -->
<script lang="ts">
  import BarcodeIcon from '@lucide/svelte/icons/barcode';
  import CircleIcon from '@lucide/svelte/icons/circle';
  import ImageIcon from '@lucide/svelte/icons/image';
  import LineIcon from '@lucide/svelte/icons/minus';
  import QrIcon from '@lucide/svelte/icons/qr-code';
  import EanIcon from '@lucide/svelte/icons/scan-barcode';
  import RectangleIcon from '@lucide/svelte/icons/square';
  import TextIcon from '@lucide/svelte/icons/type';
  import type { Picture } from '$lib/backend';
  import { Button } from '$lib/components/ui/button';
  import { editor } from '$lib/editor.svelte';
  import { files, leaveField } from '$lib/files.svelte';
  import { align, round } from '$lib/geometry';
  import { newObject, type ObjectType } from '$lib/label';
  import { texts } from '$lib/texts';

  /** A new picture is at most this wide and high. */
  const PICTURE_MM = 30;

  const tools: { type: ObjectType; Icon: typeof TextIcon }[] = [
    { type: 'text', Icon: TextIcon },
    { type: 'code128', Icon: BarcodeIcon },
    { type: 'qr', Icon: QrIcon },
    { type: 'ean13', Icon: EanIcon },
    { type: 'rectangle', Icon: RectangleIcon },
    { type: 'ellipse', Icon: CircleIcon },
    { type: 'line', Icon: LineIcon },
    { type: 'image', Icon: ImageIcon },
  ];

  function add(type: ObjectType) {
    // The picture is read first, so a broken file adds nothing.
    if (type === 'image') {
      files.pickPicture(addPicture);
      return;
    }
    leaveField();
    editor.add(newObject(type, editor.label));
    if (type === 'text') editor.focusText = true;
  }

  /** Adds an image object with the shape of the picture, which it keeps, in the
      middle. */
  function addPicture({ data, width, height }: Picture) {
    const { width_mm, height_mm } = editor.label;
    const scale = Math.min(
      Math.min(PICTURE_MM, width_mm) / width,
      Math.min(PICTURE_MM, height_mm) / height,
    );
    const object = newObject('image', editor.label);
    Object.assign(object, {
      data,
      width_mm: round(width * scale),
      height_mm: round(height * scale),
      lock_aspect: true,
    });
    align([object], 'centre', editor.label);
    align([object], 'middle', editor.label);
    editor.add(object);
  }
</script>

<nav class="bg-background flex min-h-0 flex-col gap-1 overflow-y-auto border-e p-1.5">
  {#each tools as { type, Icon } (type)}
    <Button
      variant="ghost"
      class="h-auto flex-col gap-1 px-0 py-2 text-xs"
      aria-label={texts.addBar(type)}
      onclick={() => add(type)}
    >
      <Icon class="size-5" />
      {texts.objectNames[type]}
    </Button>
  {/each}
</nav>
