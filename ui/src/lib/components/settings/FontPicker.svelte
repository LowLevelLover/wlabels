<!-- A list of all fonts that can be searched. Each name is shown in its font. -->
<script lang="ts" module>
  import { fontNames } from '$lib/backend';

  // The fonts do not change while the app runs, so they are asked for once.
  const allNames = fontNames();
</script>

<script lang="ts">
  import ChevronsUpDownIcon from '@lucide/svelte/icons/chevrons-up-down';
  import { Combobox } from 'bits-ui';
  import { leaveField } from '$lib/files.svelte';
  import { texts } from '$lib/texts';

  let { value, onchange }: { value: string; onchange: (font: string) => void } = $props();

  let names = $state<string[]>([]);
  allNames.then((all) => (names = all));

  let open = $state(false);
  let search = $state('');
  const found = $derived(
    names.filter((name) => name.toLowerCase().includes(search.toLowerCase())),
  );

  /** A font was picked from the list, so the keys act on the label again. */
  function choose(name: string) {
    // Picking the present font once more gives no name.
    if (name) onchange(name);
    open = false;
    search = '';
    leaveField();
  }
</script>

<div class="grid gap-1.5">
  <span class="text-muted-foreground text-xs">{texts.settings.font}</span>
  <!-- The box keeps its own copy of the shown name. It is made anew for another
       font, so that it shows the old name again after Undo. -->
  {#key value}
    <Combobox.Root
      type="single"
      bind:open={() => open,
      (isOpen) => {
        open = isOpen;
        search = '';
      }}
      bind:value={() => value, choose}
      inputValue={open ? search : value}
    >
      <div class="relative">
        <!-- While the list is open, the field is empty and searches in it. -->
        <Combobox.Input
          aria-label={texts.settings.font}
          placeholder={open ? texts.settings.searchFont : value}
          class="border-input dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-8 w-full rounded-lg border bg-transparent ps-2.5 pe-8 text-sm outline-none focus-visible:ring-3"
          onclick={() => (open = true)}
          oninput={(event) => (search = event.currentTarget.value)}
        />
        <Combobox.Trigger
          aria-label={texts.settings.font}
          class="text-muted-foreground absolute end-2 top-2"
        >
          <ChevronsUpDownIcon class="size-4" />
        </Combobox.Trigger>
      </div>
      <Combobox.Portal>
        <Combobox.Content
          sideOffset={4}
          class="data-open:animate-in data-closed:animate-out data-open:fade-in-0 data-closed:fade-out-0 data-open:zoom-in-95 data-closed:zoom-out-95 snappy bg-popover text-popover-foreground border-border z-50 origin-(--bits-combobox-content-transform-origin) max-h-72 w-(--bits-combobox-anchor-width) overflow-y-auto rounded-lg border p-1 shadow-md"
        >
          {#each found as name (name)}
            <Combobox.Item
              value={name}
              label={name}
              class="data-highlighted:bg-accent shrink-0 cursor-default truncate rounded-md px-2 py-1.5 text-sm"
              style="font-family: {JSON.stringify(name)}"
            >
              {name}
            </Combobox.Item>
          {:else}
            <p class="text-muted-foreground px-2 py-1.5 text-sm">{texts.settings.noFont}</p>
          {/each}
        </Combobox.Content>
      </Combobox.Portal>
    </Combobox.Root>
  {/key}
</div>
