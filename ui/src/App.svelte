<script lang="ts">
  import AddBar from '$lib/components/AddBar.svelte';
  import Canvas from '$lib/components/Canvas.svelte';
  import ListPanel from '$lib/components/list/ListPanel.svelte';
  import RowPager from '$lib/components/list/RowPager.svelte';
  import Settings from '$lib/components/Settings.svelte';
  import TopBar from '$lib/components/TopBar.svelte';
  import * as Tooltip from '$lib/components/ui/tooltip';
  import { pressKey } from '$lib/keys';
  import { language } from '$lib/language.svelte';
  import { list } from '$lib/list.svelte';

  list.watch();
</script>

<svelte:window onkeydown={pressKey} />

<!-- Made anew for another language. The label, the list and what is selected are
     not kept in here, so they stay. -->
{#key language.code}
  <Tooltip.Provider delayDuration={400}>
    <div class="grid h-screen grid-rows-[3rem_minmax(0,1fr)]">
      <div><TopBar /></div>
      <div class="relative flex min-h-0 flex-col overflow-clip">
        <!-- Under a list that fills the page, the label stays as it is. -->
        <div
          class="grid min-h-0 flex-1 grid-cols-[5.5rem_minmax(0,1fr)_18rem] grid-rows-[minmax(0,1fr)]"
          style:margin-bottom={list.open && list.full ? `${list.height}px` : undefined}
        >
          <AddBar />
          <div class="relative grid min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)]">
            <Canvas />
            {#if list.hasList && list.values?.rows.length}
              <RowPager />
            {/if}
          </div>
          <Settings />
        </div>
        {#if list.open}
          <ListPanel />
        {/if}
      </div>
    </div>
  </Tooltip.Provider>
{/key}
