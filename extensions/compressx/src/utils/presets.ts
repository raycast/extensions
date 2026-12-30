import { run } from "./run";

export type Preset = {
  id: string;
  name: string;
};

// The presets built into the app (CompressionPreset.builtInPresets).
export const BUILT_IN_PRESETS: Preset[] = [
  { id: "builtin-high-quality", name: "High Quality" },
  { id: "builtin-web-optimized", name: "Web Optimized" },
  { id: "builtin-smallest-file-size", name: "Smallest File Size" },
];

const readSavedPresets = async (bundleId: string): Promise<Preset[]> => {
  try {
    // Export through cfprefsd so presets saved moments ago are included, then pull out the one key.
    const preferences = await run("/usr/bin/defaults", ["export", bundleId, "-"]);
    const json = await run(
      "/usr/bin/plutil",
      ["-extract", "savedCompressionPresets", "raw", "-o", "-", "-"],
      preferences,
    );
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is Preset =>
          typeof item === "object" && item !== null && typeof item.id === "string" && typeof item.name === "string",
      )
      .map(({ id, name }) => ({ id, name }));
  } catch {
    // No saved presets yet, or the preferences could not be read.
    return [];
  }
};

/** Presets the user saved in Compresto, across every installed copy of the app. */
export const getSavedPresets = async (bundleIds: string[]): Promise<Preset[]> => {
  const lists = await Promise.all(bundleIds.map(readSavedPresets));
  const seen = new Set<string>();
  return lists.flat().filter((preset) => {
    if (seen.has(preset.id)) return false;
    seen.add(preset.id);
    return true;
  });
};
