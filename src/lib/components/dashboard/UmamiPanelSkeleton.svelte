<script lang="ts">
	import Skeleton from '#lib/components/dashboard/Skeleton.svelte';
</script>

<div class="grid grid-cols-1 gap-2.5 xl:grid-cols-2">
	<div class="panel min-w-0 px-4 py-3">
		<div class="flex h-7 items-center gap-2.5">
			<Skeleton class="size-6 flex-none" />
			<Skeleton class="h-4 w-32" />
		</div>
		<div class="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-5">
			{#each { length: 5 } as _, range (range)}
				<Skeleton class="h-[86px]" />
			{/each}
		</div>
	</div>
</div>
