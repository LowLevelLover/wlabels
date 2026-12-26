<script lang="ts">
	import { Slider as SliderPrimitive } from "bits-ui";
	import { cn, type WithoutChildrenOrChild } from "$lib/utils.js";

	let {
		ref = $bindable(null),
		value = $bindable(),
		class: className,
		"aria-label": label,
		...restProps
	}: WithoutChildrenOrChild<SliderPrimitive.RootProps> & { type: "single" } = $props();
</script>

<SliderPrimitive.Root
	bind:ref
	bind:value={value as never}
	data-slot="slider"
	class={cn(
		"relative flex w-full touch-none items-center py-1.5 select-none data-disabled:opacity-50",
		className
	)}
	{...restProps as { type: "single" }}
>
	<span
		data-slot="slider-track"
		class="bg-input relative h-1 w-full grow overflow-hidden rounded-full"
	>
		<SliderPrimitive.Range data-slot="slider-range" class="bg-primary absolute h-full" />
	</span>
	<SliderPrimitive.Thumb
		index={0}
		aria-label={label}
		data-slot="slider-thumb"
		class="border-ring ring-ring/50 relative block size-3.5 shrink-0 rounded-full border bg-white transition-[box-shadow] outline-none select-none after:absolute after:-inset-2 hover:ring-3 focus-visible:ring-3 data-active:ring-3"
	/>
</SliderPrimitive.Root>
