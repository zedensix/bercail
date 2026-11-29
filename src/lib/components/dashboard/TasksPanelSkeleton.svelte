<script lang="ts">
	import Skeleton from '#lib/components/dashboard/Skeleton.svelte';
</script>

<div class="panel @container min-w-0 px-4 py-3">
	<div class="flex h-7 items-center gap-2.5">
		<Skeleton class="size-6 flex-none" />
		<Skeleton class="h-4 w-14" />
		<Skeleton class="h-3 w-12" />
	</div>
	<div class="mt-2.5 grid gap-2 @lg:grid-cols-2 @4xl:grid-cols-3">
		{#each { length: 4 } as _, task (task)}
			<Skeleton class="h-[50px]" />
		{/each}
	</div>
</div>
