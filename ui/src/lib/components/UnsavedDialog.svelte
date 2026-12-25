<!-- Asks what to do with unsaved changes. -->
<script lang="ts">
  import { Button } from '$lib/components/ui/button';
  import * as Dialog from '$lib/components/ui/dialog';
  import { files } from '$lib/files.svelte';
  import { texts } from '$lib/texts';
</script>

<!-- Escape and a click beside the dialog mean Cancel. -->
<Dialog.Root bind:open={() => true, (open) => !open && files.answer?.('cancel')}>
  <Dialog.Content showCloseButton={false}>
    <Dialog.Header>
      <Dialog.Title>{texts.unsaved.title}</Dialog.Title>
      <Dialog.Description>{texts.unsaved.body}</Dialog.Description>
    </Dialog.Header>
    <Dialog.Footer>
      <Button variant="ghost" class="sm:me-auto" onclick={() => files.answer?.('discard')}>
        {texts.unsaved.discard}
      </Button>
      <Button variant="outline" onclick={() => files.answer?.('cancel')}>
        {texts.unsaved.cancel}
      </Button>
      <Button onclick={() => files.answer?.('save')}>{texts.unsaved.save}</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
