<script lang="ts">
	import ArrowLeftIcon from '@lucide/svelte/icons/arrow-left';
	import ArrowRightIcon from '@lucide/svelte/icons/arrow-right';
	import SettingsIcon from '@lucide/svelte/icons/settings-2';
	import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.ts';
	import { SPANS, type Span, type Tile } from '#lib/layout.ts';
	import { cn } from '#lib/utils.ts';

	type Props = {
		tile: Tile;
		span: Span;
		onresize: (span: Span) => void;
		onmove: (offset: -1 | 1) => void;
		class?: string;
	};

	let { tile, span, onresize, onmove, class: className }: Props = $props();

	const SNAPS: { span: Span; label: string; key: string }[] = [
		{ span: 'full', label: 'Full width', key: '1' },
		{ span: 'two-thirds', label: 'Two thirds', key: '2' },
		{ span: 'half', label: 'Half', key: '3' },
		{ span: 'third', label: 'Third', key: '4' }
	];

	function onkeydown(event: KeyboardEvent) {
		const snap = SNAPS.find((option) => option.key === event.key);
		const offset = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : null;
		if (!snap && !offset) {
			return;
		}
		// Kept from the page's shortcuts: typing opens search and arrows move between tiles.
		event.preventDefault();
		event.stopPropagation();
		if (snap) {
			onresize(snap.span);
		} else if (offset) {
			onmove(offset);
		}
	}
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger
		{onkeydown}
		class={cn(
			'bg-card border-border text-muted-foreground hover:text-foreground focus-visible:ring-ring data-[state=open]:text-foreground flex size-5 cursor-pointer items-center justify-center rounded-full border shadow-sm outline-none focus-visible:ring-2',
			className
		)}
		title="Panel size"
		aria-label="Size of the {tile} panel"
	>
		<SettingsIcon class="size-3" />
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="end" class="w-52">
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
