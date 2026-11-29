<script lang="ts">
	import Skeleton from '#lib/components/dashboard/Skeleton.svelte';
</script>

<div class="grid grid-cols-[repeat(auto-fit,minmax(min(28rem,100%),1fr))] gap-2.5">
	<div class="panel @container min-w-0 px-4 py-3">
		<div class="flex h-7 items-center gap-2.5">
			<Skeleton class="size-6 flex-none" />
			<Skeleton class="h-4 w-32" />
		</div>
		<div class="mt-2.5 grid grid-cols-2 gap-2 @md:grid-cols-5">
			{#each { length: 5 } as _, range (range)}
				<Skeleton class="h-[86px]" />
			{/each}
		</div>
	</div>
</div>
