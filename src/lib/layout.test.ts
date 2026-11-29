import { expect, test } from "bun:test";
import {
	arrangeTiles,
	dropTile,
	dropZone,
	mergeLayout,
	moveTile,
	normalizeLayout,
	parseTileHeights,
	resizeTile,
	type Tile,
	type TileLayout,
} from "./layout";

const ids = (layout: TileLayout[]) => layout.map((tile) => tile.id);

test("normalizeLayout keeps known tiles once, fixes bad spans and appends the missing ones", () => {
	expect(
		normalizeLayout([
			{ id: "links", span: "third" },
			{ id: "nope", span: "half" },
			{ id: "links", span: "full" },
			{ id: "ci", span: "huge" },
			null,
		]),
	).toEqual([
		{ id: "links", span: "third" },
		{ id: "ci", span: "half" },
		{ id: "weather", span: "half" },
		{ id: "system", span: "half" },
		{ id: "analytics", span: "full" },
		{ id: "tasks", span: "half" },
	]);
	expect(ids(normalizeLayout("garbage"))).toEqual([
		"weather",
		"system",
		"analytics",
		"tasks",
		"ci",
		"links",
	]);
});

test("normalizeLayout reads the older id-only layouts, legacy rows included", () => {
	expect(
		ids(normalizeLayout(["links", "work", "overview", "analytics"])),
	).toEqual(["links", "tasks", "ci", "weather", "system", "analytics"]);
	expect(normalizeLayout(["ci"])[0]).toEqual({ id: "ci", span: "half" });
});

test("mergeLayout reorders visible tiles around hidden ones", () => {
	const layout = normalizeLayout(["weather", "analytics", "ci", "links"]);
	const visible = [layout[3], layout[0], layout[2]];
	expect(ids(mergeLayout(layout, visible)).slice(0, 4)).toEqual([
		"links",
		"analytics",
		"weather",
		"ci",
	]);
});

const heights =
	(table: Partial<Record<Tile, number>>) => (id: Tile, columns: number) =>
		(table[id] ?? 100) * (columns === 6 ? 0.5 : 1);

const placement = (
	layout: TileLayout[],
	table: Partial<Record<Tile, number>>,
) =>
	arrangeTiles(layout, heights(table), 10).tiles.map(
		({ id, x, y, columns }) => `${id} x${x} y${y} w${columns}`,
	);

test("arrangeTiles slides a tile up beside a taller one", () => {
	const layout: TileLayout[] = [
		{ id: "ci", span: "half" },
		{ id: "analytics", span: "half" },
		{ id: "tasks", span: "half" },
		{ id: "links", span: "full" },
	];
	expect(placement(layout, { ci: 400, analytics: 100, tasks: 100 })).toEqual([
		"ci x0 y0 w3",
		"analytics x3 y0 w3",
		"tasks x3 y110 w3",
		"links x0 y410 w6",
	]);
});

test("arrangeTiles keeps order: a tile never sits above the one before it", () => {
	const layout: TileLayout[] = [
		{ id: "ci", span: "half" },
		{ id: "analytics", span: "half" },
		{ id: "links", span: "full" },
		{ id: "tasks", span: "third" },
	];
	// tasks would fit under analytics, but links came first and sits below ci.
	expect(placement(layout, { ci: 400, analytics: 100 }).slice(2)).toEqual([
		"links x0 y410 w6",
		"tasks x0 y470 w6",
	]);
});

test("arrangeTiles widens a tile into room the next one can't use, measured at the new width", () => {
	const layout: TileLayout[] = [
		{ id: "weather", span: "half" },
		{ id: "system", span: "half" },
		{ id: "tasks", span: "half" },
		{ id: "links", span: "full" },
	];
	const { tiles, height } = arrangeTiles(
		layout,
		heights({ weather: 80, system: 80, tasks: 300, links: 200 }),
		10,
	);
	expect(tiles.map(({ id, x, columns }) => `${id} x${x} w${columns}`)).toEqual([
		"weather x0 w3",
		"system x3 w3",
		"tasks x0 w6",
		"links x0 w6",
	]);
	// tasks is laid out at its widened height (150), not its half width one (300).
	expect(tiles[3].y).toBe(90 + 150 + 10);
	expect(height).toBe(250 + 100);
	// A tile that the next one can share stays at its own width.
	expect(
		placement(
			[
				{ id: "tasks", span: "third" },
				{ id: "ci", span: "two-thirds" },
			],
			{},
		),
	).toEqual(["tasks x0 y0 w2", "ci x2 y0 w4"]);
});

test("dropZone splits on the outer thirds, otherwise goes above or below", () => {
	const box = { left: 0, top: 0, width: 100, height: 100 };
	expect(dropZone({ x: 10, y: 90 }, box, true)).toBe("left");
	expect(dropZone({ x: 90, y: 10 }, box, true)).toBe("right");
	expect(dropZone({ x: 50, y: 10 }, box, true)).toBe("before");
	expect(dropZone({ x: 50, y: 90 }, box, true)).toBe("after");
	expect(dropZone({ x: 10, y: 90 }, box, false)).toBe("after");
});

test("dropTile beside a tile shares its width, above or below keeps the span", () => {
	const layout = normalizeLayout([]);
	const besideLinks = dropTile(layout, {
		dragged: "ci",
		target: "links",
		zone: "right",
		targetColumns: 6,
	});
	expect(besideLinks.slice(-2)).toEqual([
		{ id: "links", span: "half" },
		{ id: "ci", span: "half" },
	]);
	expect(
		dropTile(layout, {
			dragged: "ci",
			target: "tasks",
			zone: "left",
			targetColumns: 6,
		}).slice(3, 5),
	).toEqual([
		{ id: "ci", span: "half" },
		{ id: "tasks", span: "half" },
	]);
	expect(
		dropTile(layout, {
			dragged: "weather",
			target: "system",
			zone: "right",
			targetColumns: 6,
		}).slice(0, 2),
	).toEqual([
		{ id: "system", span: "half" },
		{ id: "weather", span: "half" },
	]);
	expect(
		ids(
			dropTile(layout, {
				dragged: "links",
				target: "weather",
				zone: "before",
				targetColumns: 3,
			}),
		)[0],
	).toBe("links");
	expect(
		dropTile(layout, {
			dragged: "links",
			target: "weather",
			zone: "before",
			targetColumns: 3,
		})[0].span,
	).toBe("full");
	expect(
		dropTile(layout, {
			dragged: "ci",
			target: "ci",
			zone: "left",
			targetColumns: 3,
		}),
	).toBe(layout);
});

test("resizeTile and moveTile", () => {
	const layout = normalizeLayout([]);
	expect(resizeTile(layout, "ci", "third")[4]).toEqual({
		id: "ci",
		span: "third",
	});
	expect(ids(moveTile(layout, "system", -1)).slice(0, 2)).toEqual([
		"system",
		"weather",
	]);
	expect(moveTile(layout, "weather", -1)).toBe(layout);
	expect(moveTile(layout, "links", 1)).toBe(layout);
});

test("parseTileHeights keeps only known tiles with sane heights", () => {
	expect(
		parseTileHeights(
			JSON.stringify({
				"ci:3": 420,
				"ci:9": 10,
				"nope:3": 10,
				"tasks:6": -1,
				"links:6": "big",
				"weather:2": 80,
			}),
		),
	).toEqual({ "ci:3": 420, "weather:2": 80 });
	expect(parseTileHeights("not json")).toEqual({});
	expect(parseTileHeights("[1]")).toEqual({});
	expect(parseTileHeights(undefined)).toEqual({});
});
