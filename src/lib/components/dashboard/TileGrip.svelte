<script lang="ts">
	import ArrowLeftIcon from '@lucide/svelte/icons/arrow-left';
	import ArrowRightIcon from '@lucide/svelte/icons/arrow-right';
	import GripVerticalIcon from '@lucide/svelte/icons/grip-vertical';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.ts';
	import { SPANS, type Span, type Tile } from '#lib/layout.ts';

	type Props = {
		tile: Tile;
		span: Span;
		onresize: (span: Span) => void;
		onmove: (offset: -1 | 1) => void;
		ondragstart: (event: DragEvent) => void;
		ondragend: (event: DragEvent) => void;
	};

	let { tile, span, onresize, onmove, ondragstart, ondragend }: Props = $props();

	const SNAPS: { span: Span; label: string; key: string }[] = [
		{ span: 'full', label: 'Full width', key: '1' },
		{ span: 'two-thirds', label: 'Two thirds', key: '2' },
		{ span: 'half', label: 'Half', key: '3' },
		{ span: 'third', label: 'Third', key: '4' }
	];

	let open = $state(false);
	let grip: HTMLElement | null = $state(null);

	function onkeydown(event: KeyboardEvent) {
		const snap = SNAPS.find((option) => option.key === event.key);
		const offset = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : null;
		const opens = event.key === 'Enter' || event.key === ' ';
		if (!snap && !offset && !opens) {
			return;
		}
		// Kept from the page's shortcuts: typing opens search and arrows move between tiles.
		event.preventDefault();
		event.stopPropagation();
		if (snap) {
			onresize(snap.span);
		} else if (offset) {
			onmove(offset);
		} else {
			open = true;
		}
	}
</script>

<!-- Not a <button>: Firefox won't start a native drag from one. -->
<span
	bind:this={grip}
	role="button"
	tabindex="0"
	draggable="true"
	{ondragstart}
	{ondragend}
	onclick={() => (open = true)}
	{onkeydown}
	class="text-muted-foreground/50 hover:text-foreground focus-visible:text-foreground focus-visible:ring-ring block cursor-grab rounded-sm outline-none focus-visible:ring-2 active:cursor-grabbing"
	title="Drag to move or snap beside another panel, click for sizes"
	aria-label="Layout of the {tile} panel"
	aria-haspopup="menu"
	aria-expanded={open}
>
	<GripVerticalIcon class="size-3.5" />
</span>

<DropdownMenu.Root bind:open>
	<DropdownMenu.Content
		customAnchor={grip}
		class="w-52"
		onCloseAutoFocus={(event) => {
			event.preventDefault();
			grip?.focus();
		}}
	>
		<DropdownMenu.RadioGroup value={span} onValueChange={(value) => onresize(value as Span)}>
			{#each SNAPS as snap (snap.span)}
				<DropdownMenu.RadioItem value={snap.span} closeOnSelect>
					<span class="border-border flex h-3 w-7 flex-none rounded-[3px] border p-px">
						<span
							class="bg-primary rounded-[1.5px]"
							style:width="{(SPANS[snap.span] / SPANS.full) * 100}%"
						></span>
					</span>
					{snap.label}
					<DropdownMenu.Shortcut>{snap.key}</DropdownMenu.Shortcut>
				</DropdownMenu.RadioItem>
			{/each}
		</DropdownMenu.RadioGroup>
		<DropdownMenu.Separator />
		<DropdownMenu.Item onSelect={() => onmove(-1)}>
			<ArrowLeftIcon />
			Move earlier
			<DropdownMenu.Shortcut>←</DropdownMenu.Shortcut>
		</DropdownMenu.Item>
		<DropdownMenu.Item onSelect={() => onmove(1)}>
			<ArrowRightIcon />
			Move later
			<DropdownMenu.Shortcut>→</DropdownMenu.Shortcut>
		</DropdownMenu.Item>
	</DropdownMenu.Content>
</DropdownMenu.Root>
