<!-- One choice out of a few, as buttons side by side. -->
<script lang="ts" generics="Value extends string">
  import type { Component } from 'svelte';
  import * as ToggleGroup from '$lib/components/ui/toggle-group';

  let {
    label,
    value,
    options,
    onchange,
  }: {
    /** The small title above the buttons. */
    label?: string;
    value: Value;
    options: readonly {
      value: Value;
      /** The word on the button. With an icon, it is the tooltip. */
      name: string;
      Icon?: Component;
      /** The tooltip of a button with a word. */
      hint?: string;
      class?: string;
    }[];
    onchange: (value: Value) => void;
  } = $props();
</script>

<div class="grid gap-1.5">
  {#if label}
    <span class="text-muted-foreground text-xs">{label}</span>
  {/if}
  <!-- A second press on the chosen button gives no value: the choice stays. -->
  <ToggleGroup.Root
    type="single"
    variant="outline"
    bind:value={() => value, (chosen) => chosen && onchange(chosen as Value)}
  >
    {#each options as { value, name, Icon, hint, class: className } (value)}
      <ToggleGroup.Item
        {value}
        class={className}
        title={Icon ? name : hint}
        aria-label={Icon ? name : undefined}
      >
        {#if Icon}
          <Icon />
        {:else}
          <!-- A Persian date on a button reads from the right. -->
          <span dir="auto">{name}</span>
        {/if}
      </ToggleGroup.Item>
    {/each}
  </ToggleGroup.Root>
</div>
