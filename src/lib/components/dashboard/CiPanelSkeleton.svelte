<script lang="ts">
	import Skeleton from '#lib/components/dashboard/Skeleton.svelte';
</script>

<div class="panel min-w-0 px-4 py-3">
	<div class="flex h-7 items-center gap-2.5">
		<Skeleton class="size-6 flex-none" />
		<Skeleton class="h-4 w-8" />
		<Skeleton class="h-3 w-14" />
	</div>
	<ul class="mt-2 flex flex-col">
		{#each { length: 3 } as _, repo (repo)}
			<li class="border-border flex items-center gap-3 border-b py-1.5 last:border-b-0">
				<Skeleton class="h-4 w-40" />
				<Skeleton class="ml-auto h-2.5 w-16" />
			</li>
		{/each}
	</ul>
</div>
