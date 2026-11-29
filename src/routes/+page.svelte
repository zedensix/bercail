<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { flip } from 'svelte/animate';
	import { MediaQuery } from 'svelte/reactivity';
	import { dragHandleZone, type DndEvent } from 'svelte-dnd-action';
	import { invalidate, refreshAll } from '$app/navigation';
	import { toast } from 'svelte-sonner';
	import { reorderGroups, reorderItems, saveLayout } from '#lib/remote/dashboard.remote.ts';
	import {
		dropTile,
		dropZone,
		mergeLayout,
		moveTile,
		packTiles,
		resizeTile,
		type DropZone,
		type PlacedTile,
		type Tile,
		type TileLayout
	} from '#lib/layout.ts';
	import { cn } from '#lib/utils.ts';
	import CiPanel from '#lib/components/dashboard/CiPanel.svelte';
	import CiPanelSkeleton from '#lib/components/dashboard/CiPanelSkeleton.svelte';
	import RefreshButton from '#lib/components/dashboard/RefreshButton.svelte';
	import SystemStatsPanel from '#lib/components/dashboard/SystemStatsPanel.svelte';
	import TileGrip from '#lib/components/dashboard/TileGrip.svelte';
	import SystemStatsPanelSkeleton from '#lib/components/dashboard/SystemStatsPanelSkeleton.svelte';
	import TasksPanel from '#lib/components/dashboard/TasksPanel.svelte';
	import TasksPanelSkeleton from '#lib/components/dashboard/TasksPanelSkeleton.svelte';
	import UmamiPanel from '#lib/components/dashboard/UmamiPanel.svelte';
	import UmamiPanelSkeleton from '#lib/components/dashboard/UmamiPanelSkeleton.svelte';
	import WeatherPanel from '#lib/components/dashboard/WeatherPanel.svelte';
	import WeatherPanelSkeleton from '#lib/components/dashboard/WeatherPanelSkeleton.svelte';
	import DashboardGroup from '#lib/components/DashboardGroup.svelte';
	import EmptyGroup from '#lib/components/EmptyGroup.svelte';
	import DeleteModal from '#lib/components/modals/DeleteModal.svelte';
	import GroupModal from '#lib/components/modals/GroupModal.svelte';
	import ItemModal from '#lib/components/modals/ItemModal.svelte';
	import { formatUptime } from '#lib/helpers.ts';
	import { navigateTiles } from '#lib/keyboard.ts';
	import type { Group, Item } from '#lib/model.ts';
	import type { WeatherData } from '#lib/server/monitoring/weather/weather-types.ts';
	import type { TasksSnapshot } from '#lib/server/monitoring/caldav.ts';
	import type { GithubRepoStatus } from '#lib/server/monitoring/github.ts';
	import type { UmamiWebsiteStats } from '#lib/server/monitoring/umami.ts';
	import type { MetricReading } from '#lib/server/monitoring/system/system-stats-types.ts';

	const { data } = $props();

	// Paused mid-drag: a reload would reset the live order and snap the dragged link back.
	let isDragging = false;
	const refreshTimer = setInterval(() => {
		if (!isDragging) invalidate('app:monitoring');
	}, 5000);
	onDestroy(() => clearInterval(refreshTimer));
	// The service worker painted this page from cache, so catch up right away.
	onMount(() => {
		if (navigator.serviceWorker?.controller) refreshAll();
	});

	// Follows the server data, but is overwritten while dragging so links move live.
	let groups = $derived<Group[]>(data.dashboard.groups);

	function replaceGroupItems(groupId: string, items: Item[]) {
		groups = groups.map((group) =>
			group.id === groupId
				? { ...group, items: items.map((item) => ({ ...item, groupId })) }
				: group
		);
	}

	function handleConsider(groupId: string, items: Item[]) {
		isDragging = true;
		replaceGroupItems(groupId, items);
	}

	// A move between groups finalizes both of them in a row, so they're saved together.
	const pendingGroupIds = new Set<string>();

	function handleFinalize(groupId: string, items: Item[]) {
		replaceGroupItems(groupId, items);
		pendingGroupIds.add(groupId);
		if (pendingGroupIds.size === 1) {
			setTimeout(persistOrder);
		}
	}

	async function persistOrder() {
		const payload = [...pendingGroupIds].map((groupId) => ({
			groupId,
			itemIds: groups.find((group) => group.id === groupId)?.items.map((item) => item.id) ?? []
		}));
		pendingGroupIds.clear();

		try {
			await reorderItems({ groups: payload });
		} catch {
			toast.error('Failed to save the new order');
		}
		// Reloads the layout data too, so the header search and later refreshes see the saved order.
		await refreshAll();
		isDragging = false;
	}

	const groupFlipDurationMs = 150;

	function handleGroupConsider(event: CustomEvent<DndEvent<Group>>) {
		isDragging = true;
		groups = event.detail.items;
	}

	async function handleGroupFinalize(event: CustomEvent<DndEvent<Group>>) {
		groups = event.detail.items;
		try {
			await reorderGroups(groups.map((group) => group.id));
		} catch {
			toast.error('Failed to save the new order');
		}
		await refreshAll();
		isDragging = false;
	}

	let weather: {
		lastUpdated: number;
		data: WeatherData | null;
	} = $state({
		lastUpdated: 0,
		data: null
	});
	let system: {
		lastUpdated: number;
		data: MetricReading[] | null;
	} = $state({
		lastUpdated: 0,
		data: null
	});

	// Kept across refreshes so the panels don't flicker.
	let analytics: UmamiWebsiteStats[] | null = $state(null);
	let tasks: TasksSnapshot | null = $state(null);
	let ci: GithubRepoStatus[] | null = $state(null);

	let linkStatuses: Record<string, boolean> | undefined = $state();

	// Known from settings before any data loads, so configured panels hold their place with a skeleton.
	function isVisible(tile: TileLayout) {
		if (tile.id === 'analytics' || tile.id === 'tasks' || tile.id === 'ci') {
			return data.configured[tile.id];
		}
		return true;
	}
	// Follows the server data, but is overwritten on a change so it shows before the save lands.
	let tiles = $derived(data.layout.filter(isVisible));
	let placed = $derived(packTiles(tiles));

	// Weather and system stats are one strip high, so in a row of their own they match heights.
	function stretches(tile: PlacedTile) {
		const row = placed.filter((other) => other.row === tile.row);
		return row.length > 1 && row.every((other) => other.id === 'weather' || other.id === 'system');
	}

	async function updateLayout(next: TileLayout[]) {
		isDragging = true;
		tiles = next;
		try {
			await saveLayout(mergeLayout(data.layout, next));
		} catch {
			toast.error('Failed to save the new layout');
		}
		await refreshAll();
		isDragging = false;
	}

	// Side by side only shows on wide screens, so narrow ones only move tiles above or below.
	const wideScreen = new MediaQuery('min-width: 80rem');
	let draggedTile: Tile | null = $state(null);
	let dropTarget: { id: Tile; zone: DropZone } | null = $state(null);

	const dropPreviewClass: Record<DropZone, string> = {
		left: 'inset-y-0 left-0 w-1/2 rounded-lg border-2 border-primary bg-primary/15',
		right: 'inset-y-0 right-0 w-1/2 rounded-lg border-2 border-primary bg-primary/15',
		before: '-top-3 inset-x-0 h-1.5 rounded-full bg-primary',
		after: '-bottom-3 inset-x-0 h-1.5 rounded-full bg-primary'
	};

	function handleTileDragStart(tile: Tile, event: DragEvent) {
		isDragging = true;
		draggedTile = tile;
		if (!event.dataTransfer) {
			return;
		}
		event.dataTransfer.effectAllowed = 'move';
		event.dataTransfer.setData('text/plain', tile);
		const section = (event.currentTarget as Element).closest('[data-panel]');
		if (section) {
			const box = section.getBoundingClientRect();
			event.dataTransfer.setDragImage(section, event.clientX - box.left, event.clientY - box.top);
		}
	}

	function handleTileDragOver(event: DragEvent) {
		if (!draggedTile) {
			return;
		}
		event.preventDefault();
		const section = (event.target as Element).closest<HTMLElement>('[data-panel]');
		const id = section?.dataset.panel as Tile | undefined;
		if (!section || !id || id === draggedTile) {
			dropTarget = null;
			return;
		}
		const zone = dropZone(
			{ x: event.clientX, y: event.clientY },
			section.getBoundingClientRect(),
			wideScreen.current
		);
		if (dropTarget?.id !== id || dropTarget.zone !== zone) {
			dropTarget = { id, zone };
		}
	}

	function handleTileDrop(event: DragEvent) {
		if (!draggedTile) {
			return;
		}
		event.preventDefault();
		const target = dropTarget;
		const dragged = draggedTile;
		draggedTile = null;
		dropTarget = null;
		if (target) {
			updateLayout(dropTile(tiles, dragged, target.id, target.zone));
		} else {
			isDragging = false;
		}
	}

	// Dropped outside the dashboard, or cancelled with Escape.
	function handleTileDragEnd() {
		if (draggedTile) {
			draggedTile = null;
			dropTarget = null;
			isDragging = false;
		}
	}

	$effect(() => {
		data.weather.then((data) => {
			weather = { lastUpdated: Date.now(), data };
		});

		data.linkStatuses.then((statuses) => {
			linkStatuses = statuses;
		});

		data.analytics.then(
			(data) => {
				analytics = data;
			},
			() => {}
		);

		data.tasks.then(
			(data) => {
				tasks = data;
			},
			() => {}
		);

		data.ci.then(
			(data) => {
				ci = data;
			},
			() => {}
		);

		data.system.then((data) => {
			system = { lastUpdated: Date.now(), data };
		});
	});
</script>

<svelte:document onkeydown={navigateTiles} />

<svelte:head>
	<title>{data.config.appTitle} - Dashboard</title>
</svelte:head>

{#snippet loadError(what: string)}
	<p class="panel text-muted-foreground px-4 py-3 text-sm">Failed to load {what}</p>
{/snippet}

<main
	class="grid gap-x-5 gap-y-4.5 xl:grid-cols-6"
	ondragover={handleTileDragOver}
	ondrop={handleTileDrop}
	aria-label="Dashboard"
>
	{#each placed as tile (tile.id)}
		<section
			data-panel={tile.id}
			class={cn(
				'relative grid min-w-0 xl:col-span-(--columns)',
				!stretches(tile) && 'self-start',
				draggedTile === tile.id && 'opacity-40'
			)}
			style:--columns={tile.columns}
			animate:flip={{ duration: groupFlipDurationMs }}
		>
			<!-- In the gutter, so it doesn't eat into the panels. -->
			<div class="absolute top-1.5 -left-4.5">
				<TileGrip
					tile={tile.id}
					span={tile.span}
					onresize={(span) => updateLayout(resizeTile(tiles, tile.id, span))}
					onmove={(offset) => updateLayout(moveTile(tiles, tile.id, offset))}
					ondragstart={(event) => handleTileDragStart(tile.id, event)}
					ondragend={handleTileDragEnd}
				/>
			</div>
			{#if dropTarget?.id === tile.id}
				<div
					class={cn('pointer-events-none absolute z-10', dropPreviewClass[dropTarget.zone])}
				></div>
			{/if}
			{#if tile.id === 'weather'}
				{#if weather.data}
					<WeatherPanel
						weather={weather.data.snapshot}
						locationConfigured={weather.data.configured}
					/>
				{:else}
					{#await data.weather}
						<WeatherPanelSkeleton />
					{:catch}
						{@render loadError('weather')}
					{/await}
				{/if}
			{:else if tile.id === 'system'}
				{#if system.data}
					<SystemStatsPanel stats={system.data} lastUpdated={system.lastUpdated} />
				{:else}
					{#await data.system}
						<SystemStatsPanelSkeleton />
					{:catch}
						{@render loadError('system stats')}
					{/await}
				{/if}
			{:else if tile.id === 'analytics'}
				{#if analytics}
					<UmamiPanel websites={analytics} />
				{:else}
					{#await data.analytics}
						<UmamiPanelSkeleton />
					{:catch}
						{@render loadError('analytics')}
					{/await}
				{/if}
			{:else if tile.id === 'tasks'}
				{#if tasks}
					<TasksPanel snapshot={tasks} />
				{:else}
					{#await data.tasks}
						<TasksPanelSkeleton />
					{:catch}
						{@render loadError('tasks')}
					{/await}
				{/if}
			{:else if tile.id === 'ci'}
				{#if ci}
					<CiPanel repos={ci} />
				{:else}
					{#await data.ci}
						<CiPanelSkeleton />
					{:catch}
						{@render loadError('CI')}
					{/await}
				{/if}
			{:else if tile.id === 'links'}
				<div class="flex flex-col gap-4.5">
					<RefreshButton section="links" label="Links" class="-mb-3 self-end" />
					<div
						class="flex flex-col gap-4.5"
						use:dragHandleZone={{
							items: groups,
							type: 'group',
							flipDurationMs: groupFlipDurationMs,
							dropTargetStyle: {}
						}}
						onconsider={handleGroupConsider}
						onfinalize={handleGroupFinalize}
					>
						{#each groups as group (group.id)}
							<div animate:flip={{ duration: groupFlipDurationMs }}>
								<DashboardGroup
									{group}
									{linkStatuses}
									onConsider={handleConsider}
									onFinalize={handleFinalize}
								/>
							</div>
						{/each}
					</div>
					<EmptyGroup />
				</div>
			{/if}
		</section>
	{/each}
</main>

<div class="text-muted-foreground mt-5 text-center text-[11px]">
	{#if data.uptime}
		Uptime {formatUptime(data.uptime)} ·
	{/if}
	Refreshed every 5s · <kbd class="font-mono">?</kbd> for keyboard shortcuts
</div>

<GroupModal />

<ItemModal />

<DeleteModal />
