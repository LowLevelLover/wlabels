<!-- Which rows of the list are printed, how often each and in which order. -->
<script lang="ts">
  import { Checkbox } from '$lib/components/ui/checkbox';
  import { Input } from '$lib/components/ui/input';
  import * as RadioGroup from '$lib/components/ui/radio-group';
  import * as Select from '$lib/components/ui/select';
  import { list } from '$lib/list.svelte';
  import type { Choices, Which } from '$lib/print-order';
  import { texts } from '$lib/texts';
  import Choice from './settings/Choice.svelte';

  let {
    choices = $bindable(),
    count,
  }: {
    choices: Choices;
    /** The number of rows of the list. */
    count: number;
  } = $props();

  const columns = $derived(list.values?.names.filter((name) => name !== 'today') ?? []);

  const parities = [
    { value: 'all', name: texts.print.parityAll },
    { value: 'odd', name: texts.print.odd },
    { value: 'even', name: texts.print.even },
  ] as const;
  const orders = [
    { value: 'together', name: texts.print.together },
    { value: 'rounds', name: texts.print.rounds },
  ] as const;
</script>

<div class="grid gap-1.5">
  <span class="text-muted-foreground text-xs">{texts.print.products}</span>
  <RadioGroup.Root bind:value={() => choices.which, (chosen) => (choices.which = chosen as Which)}>
    <label class="flex items-center gap-2">
      <RadioGroup.Item value="all" />
      {texts.print.all(count)}
    </label>
    <label class="flex items-center gap-2">
      <RadioGroup.Item value="current" />
      {texts.print.current(list.current + 1)}
    </label>
    <label class="flex items-center gap-2">
      <RadioGroup.Item value="ticked" />
      {texts.print.ticked(list.ticked.size)}
    </label>
    <div class="flex items-center gap-2">
      <label class="flex items-center gap-2">
        <RadioGroup.Item value="typed" />
        {texts.print.typed}
      </label>
      <Input
        class="w-28 rtl:text-right"
        dir="ltr"
        aria-label={texts.print.typed}
        placeholder={texts.print.typedHint}
        bind:value={choices.typed}
        onfocus={() => (choices.which = 'typed')}
      />
    </div>
  </RadioGroup.Root>
</div>

<Choice
  label={texts.print.ofThese}
  value={choices.parity}
  options={parities}
  onchange={(chosen) => (choices.parity = chosen)}
/>

<div class="grid gap-1.5">
  <span class="text-muted-foreground text-xs">{texts.print.copiesOfEach}</span>
  <RadioGroup.Root
    bind:value={
      () => choices.source, (chosen) => (choices.source = chosen as Choices['source'])
    }
  >
    <div class="flex items-center gap-2">
      <label class="flex items-center gap-2">
        <RadioGroup.Item value="column" disabled={!choices.column} />
        {texts.print.fromColumn}
      </label>
      <Select.Root
        type="single"
        bind:value={
          () => choices.column,
          (chosen) => {
            choices.column = chosen;
            choices.source = 'column';
          }
        }
      >
        <Select.Trigger class="min-w-0" aria-label={texts.print.column}>
          {choices.column || texts.print.column}
        </Select.Trigger>
        <Select.Content>
          {#each columns as name (name)}
            <Select.Item value={name} label={name} />
          {/each}
        </Select.Content>
      </Select.Root>
    </div>
    <div class="flex items-center gap-2">
      <label class="flex items-center gap-2">
        <RadioGroup.Item value="fixed" />
        {texts.print.always}
      </label>
      <Input
        class="w-20 rtl:text-right"
        inputmode="numeric"
        dir="ltr"
        aria-label={texts.print.copies}
        bind:value={choices.fixed}
        onfocus={() => (choices.source = 'fixed')}
      />
    </div>
  </RadioGroup.Root>
</div>

<Choice
  label={texts.print.order}
  value={choices.together ? 'together' : 'rounds'}
  options={orders}
  onchange={(chosen) => (choices.together = chosen === 'together')}
/>
<label class="flex items-center gap-2">
  <Checkbox bind:checked={choices.lastFirst} />
  {texts.print.lastFirst}
</label>
