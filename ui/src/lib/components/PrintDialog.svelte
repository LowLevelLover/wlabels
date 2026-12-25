<!-- Choose the printer and the number of copies, and print. -->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import { printerNames, printLabel } from '$lib/backend';
  import { Button } from '$lib/components/ui/button';
  import * as Dialog from '$lib/components/ui/dialog';
  import { Input } from '$lib/components/ui/input';
  import * as Select from '$lib/components/ui/select';
  import { editor } from '$lib/editor.svelte';
  import { files } from '$lib/files.svelte';
  import { texts } from '$lib/texts';
  import { parseNumber } from './settings/fields';

  /** Where the last used printer is remembered. */
  const REMEMBERED = 'printer';
  /** How long "Sent" stays before the dialog closes, in milliseconds. */
  const CLOSE_AFTER = 1500;
  /** Enough for a big order of several rolls; more is a typing mistake. */
  const MOST_COPIES = 9999;

  /** Not set while they are being looked for. */
  let printers = $state<string[]>();
  let printer = $state('');
  let copies = $state('1');
  let error = $state('');
  let sent = $state(false);

  async function findPrinters() {
    printers = undefined;
    error = '';
    try {
      const found = await printerNames();
      const last = localStorage.getItem(REMEMBERED);
      printer = found.find((name) => name === last) ?? found[0] ?? '';
      printers = found;
    } catch (message) {
      printers = [];
      error = String(message);
    }
  }
  findPrinters();

  const number = $derived(parseNumber(copies) ?? 0);
  const copiesAreRight = $derived(
    Number.isInteger(number) && number >= 1 && number <= MOST_COPIES,
  );
  /** An object that cannot be drawn, so nothing can be printed. */
  const broken = $derived(editor.label.objects.find((object) => editor.errors[object.id]));

  const close = () => (files.printDialogOpen = false);
  let closing: ReturnType<typeof setTimeout>;
  onDestroy(() => clearTimeout(closing));

  function print(event: SubmitEvent) {
    event.preventDefault();
    files.run(async () => {
      error = '';
      try {
        await printLabel(editor.label, printer, number);
        localStorage.setItem(REMEMBERED, printer);
        sent = true;
        closing = setTimeout(close, CLOSE_AFTER);
      } catch (message) {
        error = String(message);
      }
    });
  }
</script>

<!-- While it prints, the dialog stays, so that an error is not lost. -->
<Dialog.Root bind:open={() => true, (open) => !open && !files.busy && close()}>
  <Dialog.Content>
    <Dialog.Header>
      <Dialog.Title>{texts.print.title}</Dialog.Title>
    </Dialog.Header>
    <form class="grid gap-4" onsubmit={print}>
      {#if printers === undefined}
        <p class="text-muted-foreground">{texts.print.looking}</p>
      {:else if printers.length === 0}
        <div class="flex items-center justify-between gap-2">
          <p>{texts.print.noPrinter}</p>
          <Button variant="outline" onclick={findPrinters}>{texts.print.lookAgain}</Button>
        </div>
      {:else}
        <div class="grid gap-1.5">
          <span class="text-muted-foreground text-xs">{texts.print.printer}</span>
          <Select.Root type="single" bind:value={printer}>
            <Select.Trigger class="w-full" aria-label={texts.print.printer}>
              {printer}
            </Select.Trigger>
            <Select.Content>
              {#each printers as name (name)}
                <Select.Item value={name} label={name} />
              {/each}
            </Select.Content>
          </Select.Root>
        </div>
      {/if}

      <label class="grid gap-1.5">
        <span class="text-muted-foreground text-xs">{texts.print.copies}</span>
        <Input inputmode="numeric" dir="ltr" bind:value={copies} />
      </label>

      {#if broken}
        <p class="text-destructive">
          {texts.print.fixFirst}
          {texts.objectError(broken.type, editor.errors[broken.id])}
        </p>
      {:else if !copiesAreRight}
        <p class="text-destructive">{texts.print.wrongCopies}</p>
      {/if}
      {#if error}
        <p role="alert" class="text-destructive break-words select-text">{error}</p>
      {/if}
      {#if sent}
        <p role="status">{texts.print.sent(printer)}</p>
      {/if}

      <Dialog.Footer>
        <Button
          type="submit"
          disabled={!printer || !copiesAreRight || broken !== undefined || files.busy || sent}
        >
          {texts.print.print}
        </Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
