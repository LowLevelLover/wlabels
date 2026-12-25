<!-- A button with only an icon. Its tooltip says what it does, and its key. -->
<script lang="ts">
  import { mergeProps } from 'bits-ui';
  import type { Snippet } from 'svelte';
  import { Button, type ButtonProps } from '$lib/components/ui/button';
  import * as Tooltip from '$lib/components/ui/tooltip';

  let {
    tooltip,
    children,
    ...rest
  }: ButtonProps & {
    tooltip: string;
    children: Snippet;
  } = $props();
</script>

<Tooltip.Root>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <Button variant="ghost" size="icon" aria-label={tooltip} {...mergeProps(props, rest)}>
        {@render children()}
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content side="bottom">{tooltip}</Tooltip.Content>
</Tooltip.Root>
