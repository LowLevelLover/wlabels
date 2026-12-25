<!-- Shows why something did not work. -->
<script lang="ts">
  import { Button } from '$lib/components/ui/button';
  import * as Dialog from '$lib/components/ui/dialog';
  import { files } from '$lib/files.svelte';
  import { texts } from '$lib/texts';

  const close = () => (files.error = undefined);
</script>

<Dialog.Root bind:open={() => true, (open) => !open && close()}>
  <Dialog.Content showCloseButton={false}>
    <Dialog.Header>
      <Dialog.Title>{texts.files.problem}</Dialog.Title>
      <Dialog.Description class="break-words select-text">{texts.message(files.error!)}</Dialog.Description>
    </Dialog.Header>
    <Dialog.Footer>
      <Button onclick={close}>{texts.files.ok}</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
