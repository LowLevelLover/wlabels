<!-- What can be done with the selected objects. -->
<script lang="ts">
  import CenterIcon from '@lucide/svelte/icons/align-center-vertical';
  import BottomIcon from '@lucide/svelte/icons/align-end-horizontal';
  import EndIcon from '@lucide/svelte/icons/align-end-vertical';
  import TopIcon from '@lucide/svelte/icons/align-start-horizontal';
  import MiddleIcon from '@lucide/svelte/icons/align-center-horizontal';
  import StartIcon from '@lucide/svelte/icons/align-start-vertical';
  import CopyIcon from '@lucide/svelte/icons/copy';
  import GroupIcon from '@lucide/svelte/icons/group';
  import RotateIcon from '@lucide/svelte/icons/rotate-cw';
  import TrashIcon from '@lucide/svelte/icons/trash';
  import UngroupIcon from '@lucide/svelte/icons/ungroup';
  import {
    alignSelected,
    canGroup,
    canUngroup,
    deleteSelected,
    duplicateSelected,
    groupSelected,
    rotateSelected,
    ungroupSelected,
  } from '$lib/actions';
  import IconButton from '$lib/components/IconButton.svelte';
  import { editor } from '$lib/editor.svelte';
  import { leaveField } from '$lib/files.svelte';
  import { texts } from '$lib/texts';
  import { leftToRight } from './fields';

  const alignments = [
    ...leftToRight([
      { edge: 'start' as const, name: texts.settings.alignStart, Icon: StartIcon },
      { edge: 'centre' as const, name: texts.settings.alignCentre, Icon: CenterIcon },
      { edge: 'end' as const, name: texts.settings.alignEnd, Icon: EndIcon },
    ]),
    { edge: 'top', name: texts.settings.alignTop, Icon: TopIcon },
    { edge: 'middle', name: texts.settings.alignMiddle, Icon: MiddleIcon },
    { edge: 'bottom', name: texts.settings.alignBottom, Icon: BottomIcon },
  ] as const;

  /** Ends the typing in a text field first: it has its own undo step. */
  function act(action: () => void) {
    leaveField();
    action();
  }
</script>

<div class="flex flex-col gap-1">
  <div class="flex justify-between">
    {#each alignments as { edge, name, Icon } (edge)}
      <IconButton tooltip={name} onclick={() => act(() => alignSelected(edge))}><Icon /></IconButton>
    {/each}
  </div>
  <div class="flex gap-1">
    <!-- Only a single object can be rotated. -->
    <IconButton
      tooltip={texts.settings.rotate}
      disabled={editor.selected.length !== 1}
      onclick={() => act(rotateSelected)}
    >
      <RotateIcon />
    </IconButton>
    <IconButton tooltip={texts.settings.duplicate} onclick={() => act(duplicateSelected)}>
      <CopyIcon />
    </IconButton>
    <IconButton
      tooltip={texts.settings.makeGroup}
      disabled={!canGroup()}
      onclick={() => act(groupSelected)}
    >
      <GroupIcon />
    </IconButton>
    <IconButton
      tooltip={texts.settings.ungroup}
      disabled={!canUngroup()}
      onclick={() => act(ungroupSelected)}
    >
      <UngroupIcon />
    </IconButton>
    <IconButton tooltip={texts.settings.delete} onclick={() => act(deleteSelected)}>
      <TrashIcon />
    </IconButton>
  </div>
</div>
