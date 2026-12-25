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

  // The mark of the choice is one element for all buttons, so that it slides
  // from one to the other.
  let group = $state<HTMLElement>();
  let width = $state(0);
  let mark = $state<{ left: number; width: number }>();

  $effect(() => {
    // The place of the buttons depends on these.
    value;
    options;
    width;
    const chosen = group!.querySelector<HTMLElement>('[data-state="on"]');
    mark = chosen ? { left: chosen.offsetLeft, width: chosen.offsetWidth } : undefined;
  });
</script>

<div class="grid gap-1.5">
  {#if label}
    <span class="text-muted-foreground text-xs">{label}</span>
  {/if}
  <div class="relative isolate w-fit" bind:this={group} bind:clientWidth={width}>
    {#if mark}
      <span
        class="snappy absolute inset-y-0.5 left-0 -z-10 px-0.5 transition-[translate,width]"
        style:translate="{mark.left}px"
        style:width="{mark.width}px"
      >
        <span class="bg-foreground/10 block size-full rounded-md"></span>
      </span>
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
          class={[
            'hover:bg-muted/60 aria-pressed:bg-transparent data-[state=on]:bg-transparent',
            className,
          ]}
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
</div>
