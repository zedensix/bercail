import { expect, test } from "bun:test";
import {
	dropTile,
	dropZone,
	mergeLayout,
	moveTile,
	normalizeLayout,
	packTiles,
	resizeTile,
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

test("packTiles fills rows and widens the last tile of each row to close the gap", () => {
	const packed = packTiles([
		{ id: "weather", span: "third" },
		{ id: "system", span: "third" },
		{ id: "analytics", span: "half" },
		{ id: "tasks", span: "two-thirds" },
		{ id: "ci", span: "third" },
		{ id: "links", span: "half" },
	]);
	// tasks (4) cannot fit after analytics (3), so analytics fills its row.
	expect(packed.map(({ columns, row }) => [columns, row])).toEqual([
		[2, 0],
		[4, 0],
		[6, 1],
		[4, 2],
		[2, 2],
		[6, 3],
	]);
	expect(packTiles(normalizeLayout([])).map((tile) => tile.columns)).toEqual([
		3, 3, 6, 3, 3, 6,
	]);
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
	const besideLinks = dropTile(layout, "ci", "links", "right");
	expect(besideLinks.slice(-2)).toEqual([
		{ id: "links", span: "half" },
		{ id: "ci", span: "half" },
	]);
	// tasks shows full width once ci leaves its row, so the split gives halves.
	expect(dropTile(layout, "ci", "tasks", "left").slice(3, 5)).toEqual([
		{ id: "ci", span: "half" },
		{ id: "tasks", span: "half" },
	]);
	expect(dropTile(layout, "weather", "system", "right").slice(0, 2)).toEqual([
		{ id: "system", span: "half" },
		{ id: "weather", span: "half" },
	]);
	expect(ids(dropTile(layout, "links", "weather", "before"))[0]).toBe("links");
	expect(dropTile(layout, "links", "weather", "before")[0].span).toBe("full");
	expect(dropTile(layout, "ci", "ci", "left")).toBe(layout);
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
