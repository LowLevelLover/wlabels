<script lang="ts">
  import AddBar from '$lib/components/AddBar.svelte';
  import Canvas from '$lib/components/Canvas.svelte';
  import Settings from '$lib/components/Settings.svelte';
  import TopBar from '$lib/components/TopBar.svelte';
  import * as Tooltip from '$lib/components/ui/tooltip';
  import { pressKey } from '$lib/keys';
</script>

<svelte:window onkeydown={pressKey} />

<Tooltip.Provider delayDuration={400}>
  <div class="grid h-screen grid-cols-[5.5rem_minmax(0,1fr)_18rem] grid-rows-[3rem_minmax(0,1fr)]">
    <div class="col-span-3"><TopBar /></div>
    <AddBar />
    <Canvas />
    <Settings />
  </div>
</Tooltip.Provider>
