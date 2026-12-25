<!-- A label printer seen from above, with a label coming out to the right. It has
     the same colours in both themes: the device is dark and its label white. -->
<script lang="ts">
  let { mirrored = false }: { /** The label comes out to the left. */ mirrored?: boolean } = $props();
</script>

<svg
  viewBox="0 0 32 22"
  class="h-[22px] w-8 shrink-0"
  style:transform={mirrored ? 'scaleX(-1)' : undefined}
  aria-hidden="true"
>
  <!-- the label -->
  <rect x="16" y="4.5" width="15.5" height="13" rx="1.5" fill="#fff" stroke="#404040" />
  <path d="M22 7.5h6.5M22 9.5h6.5M22 12h6.5M22 14.5h6.5" stroke="#171717" stroke-width="1.2" />
  <!-- the device, its lid and its light -->
  <rect x="0.5" y="0.5" width="18.5" height="21" rx="3.5" fill="#333" stroke="#171717" />
  <rect x="3.5" y="4" width="9" height="14" rx="2" fill="#5c5c5c" />
  <circle cx="16" cy="4.5" r="1.2" fill="#4ade80" />
</svg>
