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

export type ArrangedTile = TileLayout & {
	x: number;
	y: number;
	columns: number;
};

/**
 * Masonry: each tile goes where it sits highest, never above the one before it, so tiles slide up
 * beside taller ones but keep their order. One that leaves room beside it the next tile can't use
 * widens into it. `heightOf` gives a tile's height at a width, so widening is measured at its real width.
 */
export function arrangeTiles(
	layout: TileLayout[],
	heightOf: (id: Tile, columns: number) => number,
	gap: number,
): { tiles: ArrangedTile[]; height: number } {
	const skyline: number[] = new Array(GRID_COLUMNS).fill(0);
	const tiles: ArrangedTile[] = [];
	let floor = 0;
	layout.forEach((tile, index) => {
		const wanted = SPANS[tile.span];
		let x = 0;
		let y = Number.POSITIVE_INFINITY;
		for (let start = 0; start + wanted <= GRID_COLUMNS; start++) {
			const top = Math.max(floor, ...skyline.slice(start, start + wanted));
			if (top < y) {
				x = start;
				y = top;
			}
		}

		let left = x;
		let right = x + wanted;
		while (left > 0 && skyline[left - 1] <= y) {
			left--;
		}
		while (right < GRID_COLUMNS && skyline[right] <= y) {
			right++;
		}
		const next = layout[index + 1];
		const nextFits =
			next !== undefined &&
			SPANS[next.span] <= Math.max(x - left, right - x - wanted);
		const columns = nextFits ? wanted : right - left;
		if (!nextFits) {
			x = left;
		}

		const bottom = y + heightOf(tile.id, columns) + gap;
		skyline.fill(bottom, x, x + columns);
		floor = y;
		tiles.push({ ...tile, x, y, columns });
	});
	return { tiles, height: Math.max(0, Math.max(...skyline) - gap) };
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

export type Drop = {
	dragged: Tile;
	target: Tile;
	zone: DropZone;
	/** The target's width once the dragged tile has left, so they share that room. */
	targetColumns: number;
};

export function dropTile(
	layout: TileLayout[],
	{ dragged: draggedId, target: targetId, zone, targetColumns }: Drop,
): TileLayout[] {
	const dragged = layout.find((tile) => tile.id === draggedId);
	const withoutDragged = layout.filter((tile) => tile.id !== draggedId);
	if (
		draggedId === targetId ||
		!dragged ||
		!withoutDragged.some((tile) => tile.id === targetId)
	) {
		return layout;
	}

	const split = zone === "left" || zone === "right";
	const span = split ? splitSpan(targetColumns) : dragged.span;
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

/** Measured tile heights in pixels, by `tile:columns`, kept in a cookie so the server lays out the first paint. */
export type TileHeights = Record<string, number>;

export const TILE_HEIGHTS_COOKIE = "bercail_tile_heights";

const HEIGHT_KEY = new RegExp(`^(${TILES.join("|")}):[1-6]$`);

/** The cookie comes from the browser, so anything but known keys and sane heights is dropped. */
export function parseTileHeights(raw: string | undefined): TileHeights {
	try {
		const parsed: unknown = JSON.parse(raw ?? "{}");
		if (typeof parsed !== "object" || parsed === null) {
			return {};
		}
		return Object.fromEntries(
			Object.entries(parsed).filter(
				([key, height]) =>
					HEIGHT_KEY.test(key) &&
					typeof height === "number" &&
					height > 0 &&
					height < 20_000,
			),
		);
	} catch {
		return {};
	}
}
