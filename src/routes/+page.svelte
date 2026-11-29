<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { flip } from 'svelte/animate';
	import { MediaQuery } from 'svelte/reactivity';
	import { dragHandleZone, type DndEvent } from 'svelte-dnd-action';
	import { invalidate, refreshAll } from '$app/navigation';
	import { toast } from 'svelte-sonner';
	import GripVerticalIcon from '@lucide/svelte/icons/grip-vertical';
	import { reorderGroups, reorderItems, saveLayout } from '#lib/remote/dashboard.remote.ts';
	import {
		arrangeTiles,
		dropTile,
		dropZone,
		mergeLayout,
		moveTile,
		resizeTile,
		TILE_HEIGHTS_COOKIE,
		type DropZone,
		type Tile,
		type TileHeights,
		type TileLayout
	} from '#lib/layout.ts';
	import { cn } from '#lib/utils.ts';
	import CiPanel from '#lib/components/dashboard/CiPanel.svelte';
	import CiPanelSkeleton from '#lib/components/dashboard/CiPanelSkeleton.svelte';
	import RefreshButton from '#lib/components/dashboard/RefreshButton.svelte';
	import SystemStatsPanel from '#lib/components/dashboard/SystemStatsPanel.svelte';
	import TileSettings from '#lib/components/dashboard/TileSettings.svelte';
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

	// Side by side and masonry only show on wide screens; narrow ones stack tiles in order.
	const wideScreen = new MediaQuery('min-width: 80rem');

	const COLUMN_GAP = 20;
	const ROW_GAP = 18;
	// First guesses, until a tile has been measured once in this browser.
	const ESTIMATED_HEIGHTS: Record<Tile, number> = {
		weather: 80,
		system: 70,
		analytics: 160,
		tasks: 180,
		ci: 260,
		links: 900
	};

	// Seeded from the cookie, so the server's first paint already has the masonry layout.
	// svelte-ignore state_referenced_locally
	let tileHeights: TileHeights = $state({ ...data.tileHeights });
	// What each tile shows right now, skeletons included, for tiles never measured with content.
	let shownHeights: Partial<Record<Tile, number>> = $state({});

	function heightOf(id: Tile, columns: number) {
		const atAnyWidth = Object.entries(tileHeights).find(([key]) => key.startsWith(`${id}:`));
		return (
			tileHeights[`${id}:${columns}`] ??
			atAnyWidth?.[1] ??
			shownHeights[id] ??
			ESTIMATED_HEIGHTS[id]
		);
	}

	let arrangement = $derived(arrangeTiles(tiles, heightOf, ROW_GAP));

	function hasContent(id: Tile) {
		if (id === 'weather') return weather.data !== null;
		if (id === 'system') return system.data !== null;
		if (id === 'analytics') return analytics !== null;
		if (id === 'tasks') return tasks !== null;
		if (id === 'ci') return ci !== null;
		return true;
	}

	let cookieTimer: ReturnType<typeof setTimeout> | undefined;
	function rememberHeights() {
		clearTimeout(cookieTimer);
		cookieTimer = setTimeout(() => {
			const value = encodeURIComponent(JSON.stringify(tileHeights));
			document.cookie = `${TILE_HEIGHTS_COOKIE}=${value}; path=/; max-age=31536000; samesite=lax`;
		}, 1000);
	}

	// Heights count only once real content shows and at the width the tile is laid out at.
	function measure(node: HTMLElement, id: Tile) {
		const observer = new ResizeObserver(([entry]) => {
			const height = Math.round(entry.borderBoxSize[0].blockSize);
			shownHeights[id] = height;
			const columns = arrangement.tiles.find((tile) => tile.id === id)?.columns;
			if (!wideScreen.current || !columns || !hasContent(id)) {
				return;
			}
			const key = `${id}:${columns}`;
			if (tileHeights[key] !== height) {
				tileHeights[key] = height;
				rememberHeights();
			}
		});
		observer.observe(node);
		return { destroy: () => observer.disconnect() };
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
			const withoutDragged = tiles.filter((tile) => tile.id !== dragged);
			const targetColumns =
				arrangeTiles(withoutDragged, heightOf, ROW_GAP).tiles.find((tile) => tile.id === target.id)
					?.columns ?? 6;
			updateLayout(
				dropTile(tiles, { dragged, target: target.id, zone: target.zone, targetColumns })
			);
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
	class="relative flex flex-col gap-4.5 xl:block xl:h-(--dashboard-height)"
	style:--dashboard-height="{arrangement.height}px"
	ondragover={handleTileDragOver}
	ondrop={handleTileDrop}
	aria-label="Dashboard"
>
	{#each arrangement.tiles as tile (tile.id)}
		<section
			use:measure={tile.id}
			data-panel={tile.id}
			class={cn(
				'group/tile @container relative min-w-0 xl:absolute xl:top-(--top) xl:left-(--left) xl:w-(--width) xl:transition-[top,left] xl:duration-200',
				draggedTile === tile.id && 'opacity-40'
			)}
			style:--top="{tile.y}px"
			style:--left="calc((100% + {COLUMN_GAP}px) * {tile.x} / 6)"
			style:--width="calc((100% + {COLUMN_GAP}px) * {tile.columns} / 6 - {COLUMN_GAP}px)"
		>
			<!-- In the gutter, so it doesn't eat into the panels. -->
			<span
				draggable="true"
				ondragstart={(event) => handleTileDragStart(tile.id, event)}
				ondragend={handleTileDragEnd}
				class="text-muted-foreground/50 hover:text-foreground absolute top-1.5 -left-4.5 cursor-grab active:cursor-grabbing"
				title="Drag to move, or onto another panel's edge to share its row"
				aria-hidden="true"
			>
				<GripVerticalIcon class="size-3.5" />
			</span>
			<TileSettings
				tile={tile.id}
				span={tile.span}
				onresize={(span) => updateLayout(resizeTile(tiles, tile.id, span))}
				onmove={(offset) => updateLayout(moveTile(tiles, tile.id, offset))}
				class="absolute -top-2.5 -right-2.5 z-20 transition-opacity pointer-fine:opacity-0 pointer-fine:group-hover/tile:opacity-100 pointer-fine:focus-visible:opacity-100 pointer-fine:data-[state=open]:opacity-100"
			/>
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
					<RefreshButton section="links" label="Links" class="mr-4 -mb-3 self-end" />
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
