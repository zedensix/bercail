import { normalizeLayout, type TileLayout } from "#lib/layout.ts";
import { SettingsRepository } from "./settings-repository";

const LAYOUT_KEY = "layout";

/** Persists the dashboard tile order and widths. */
export class LayoutSettings {
	constructor(
		private readonly repository: SettingsRepository = new SettingsRepository(),
	) {}

	get(): TileLayout[] {
		try {
			return normalizeLayout(
				JSON.parse(this.repository.get(LAYOUT_KEY) ?? "[]"),
			);
		} catch {
			return normalizeLayout([]);
		}
	}

	set(layout: TileLayout[]): void {
		this.repository.set(LAYOUT_KEY, JSON.stringify(normalizeLayout(layout)));
	}
}
