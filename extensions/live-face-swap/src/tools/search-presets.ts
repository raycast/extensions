import { effects, presets, search, workspaceURL } from "../catalog";

type Input = {
  /** Short English visual keywords, such as "fox", "black white", or "blue jacket". All terms must match. Omit for all presets. */
  query?: string;
  /** Limit results to a single effect. */
  effect?: "face-swap" | "restyle" | "try-on";
};

export default function searchPresets({ query = "", effect }: Input) {
  const items = effect ? presets.filter((preset) => preset.effect === effect) : presets;
  return search(query, items).map((preset) => ({
    name: preset.name,
    effect: effects[preset.effect].title,
    description: preset.description,
    url: workspaceURL(preset),
  }));
}
