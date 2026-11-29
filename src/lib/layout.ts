/** Dashboard tiles, in their default order. */
export const TILES = [
	"weather",
	"system",
	"analytics",
	"tasks",
	"ci",
	"links",
] as const;
export type Tile = (typeof TILES)[number];

/** Widths a tile snaps to, as columns of the six column grid. */
export const SPANS = {
	full: 6,
	"two-thirds": 4,
	half: 3,
	third: 2,
} as const;
export type Span = keyof typeof SPANS;

export type TileLayout = { id: Tile; span: Span };

const GRID_COLUMNS = 6;

const DEFAULT_SPANS: Record<Tile, Span> = {
	weather: "half",
	system: "half",
	analytics: "full",
	tasks: "half",
	ci: "half",
	links: "full",
};

// Layouts saved before tiles were split out of their rows.
const LEGACY_SECTIONS: Record<string, Tile[]> = {
	overview: ["weather", "system"],
	work: ["tasks", "ci"],
};

const isTile = (id: unknown): id is Tile =>
	(TILES as readonly unknown[]).includes(id);
const isSpan = (span: unknown): span is Span =>
	typeof span === "string" && Object.hasOwn(SPANS, span);

/** Drops unknown or repeated tiles and appends missing ones, so any saved value is a full layout. Also reads the older id-only arrays. */
export function normalizeLayout(saved: unknown): TileLayout[] {
	const entries = (Array.isArray(saved) ? saved : []).flatMap(
		(entry): { id: unknown; span?: unknown }[] =>
			typeof entry === "string"
				? (LEGACY_SECTIONS[entry] ?? [entry]).map((id) => ({ id }))
				: [entry ?? {}],
	);
	const layout: TileLayout[] = [];
	for (const { id, span } of entries) {
		if (isTile(id) && !layout.some((tile) => tile.id === id)) {
			layout.push({ id, span: isSpan(span) ? span : DEFAULT_SPANS[id] });
		}
	}
	for (const id of TILES) {
		if (!layout.some((tile) => tile.id === id)) {
			layout.push({ id, span: DEFAULT_SPANS[id] });
		}
	}
	return layout;
}

/** Puts the reordered visible tiles back in place, leaving hidden ones in their slots. */
export function mergeLayout(
	layout: TileLayout[],
	visible: TileLayout[],
): TileLayout[] {
	let next = 0;
	return layout.map((tile) =>
		visible.some((shown) => shown.id === tile.id)
			? (visible[next++] ?? tile)
			: tile,
	);
}

export type PlacedTile = TileLayout & { columns: number; row: number };

/** Fills rows left to right; the last tile of a row widens to close any gap. */
export function packTiles(layout: TileLayout[]): PlacedTile[] {
	const placed: PlacedTile[] = [];
	let row = 0;
	let used = 0;
	for (const tile of layout) {
		const columns = SPANS[tile.span];
		if (used + columns > GRID_COLUMNS) {
			placed[placed.length - 1].columns += GRID_COLUMNS - used;
			row++;
			used = 0;
		}
		placed.push({ ...tile, columns, row });
		used += columns;
	}
	if (placed.length > 0) {
		placed[placed.length - 1].columns += GRID_COLUMNS - used;
	}
	return placed;
}

/** Where a dragged tile lands on another: beside it sharing its width, or above or below it. */
export type DropZone = "left" | "right" | "before" | "after";

export function dropZone(
	pointer: { x: number; y: number },
	box: { left: number; top: number; width: number; height: number },
	canSplit: boolean,
): DropZone {
	const across = (pointer.x - box.left) / box.width;
	if (canSplit && across < 0.3) {
		return "left";
	}
	if (canSplit && across > 0.7) {
		return "right";
	}
	return pointer.y - box.top < box.height / 2 ? "before" : "after";
}

/** Halves the target's on-screen width between the two tiles, never narrower than a third. */
function splitSpan(columns: number): Span {
	return columns >= SPANS.full ? "half" : "third";
}

export function dropTile(
	layout: TileLayout[],
	draggedId: Tile,
	targetId: Tile,
	zone: DropZone,
): TileLayout[] {
	if (draggedId === targetId) {
		return layout;
	}
	const dragged = layout.find((tile) => tile.id === draggedId);
	const withoutDragged = layout.filter((tile) => tile.id !== draggedId);
	// Measured once the dragged tile has left, so it shares the room the target then fills.
	const target = packTiles(withoutDragged).find((tile) => tile.id === targetId);
	if (!target || !dragged) {
		return layout;
	}

	const split = zone === "left" || zone === "right";
	const span = split ? splitSpan(target.columns) : dragged.span;
	const rest = withoutDragged.map((tile) =>
		split && tile.id === targetId ? { ...tile, span } : tile,
	);
	const index = rest.findIndex((tile) => tile.id === targetId);
	const before = zone === "left" || zone === "before";
	rest.splice(before ? index : index + 1, 0, { id: draggedId, span });
	return rest;
}

export function resizeTile(
	layout: TileLayout[],
	id: Tile,
	span: Span,
): TileLayout[] {
	return layout.map((tile) => (tile.id === id ? { ...tile, span } : tile));
}

/** Swaps a tile with its neighbour, for reordering without a pointer. */
export function moveTile(
	layout: TileLayout[],
	id: Tile,
	offset: -1 | 1,
): TileLayout[] {
	const index = layout.findIndex((tile) => tile.id === id);
	const swapWith = index + offset;
	if (index < 0 || swapWith < 0 || swapWith >= layout.length) {
		return layout;
	}
	const moved = [...layout];
	[moved[index], moved[swapWith]] = [moved[swapWith], moved[index]];
	return moved;
}
