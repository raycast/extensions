// Reads comps, the render queue and the saving version from an .aep with `aep-facts`,
// without opening After Effects. No Raycast imports, so it can be tested on its own.
//
// aep-facts is WebAssembly. Raycast bundles the extension's JavaScript but not the .wasm, so
// the .wasm is copied into assets/ (see scripts/copy-wasm.mjs) and loaded from there.

import { readFileSync, statSync } from "node:fs";
import { initSync, inspect, type AepComp, type AepInfo, type RenderQueueItem } from "aep-facts";

export type { AepComp, RenderQueueItem };

export type Project = {
  /** "27.1" or null. */
  savedWith: string | null;
  major: number | null;
  beta: boolean;
  comps: AepComp[];
  renderQueue: RenderQueueItem[];
  /** "1920×1080 · 30 fps", the project's main format. */
  format: string | null;
};

/** aep-facts refuses files over 1 GB. */
const MAX_BYTES = 1024 * 1024 * 1024;

let loaded = false;

export function loadAepFacts(wasmPath: string) {
  if (loaded) return;
  initSync({ module: readFileSync(wasmPath) });
  loaded = true;
}

export function fromInfo(info: AepInfo, summary: { width: number; height: number; frameRate: number } | null): Project {
  return {
    savedWith: info.savedWith,
    major: info.major,
    beta: info.beta,
    comps: info.comps,
    renderQueue: info.renderQueue,
    format: summary ? `${summary.width}×${summary.height} · ${fps(summary.frameRate)} fps` : null,
  };
}

/** Null when the file can't be read as an .aep (an .aepx, a damaged file, or not a project at all). */
export function readProject(path: string, wasmPath: string): Project | null {
  if (!/\.aep$/i.test(path)) return null;
  try {
    if (statSync(path).size > MAX_BYTES) return null;
    loadAepFacts(wasmPath);
    const { info, summary } = inspect(readFileSync(path));
    return fromInfo(info, summary);
  } catch {
    return null;
  }
}

const fps = (rate: number) => (Number.isInteger(rate) ? String(rate) : rate.toFixed(2).replace(/0+$/, ""));

export function formatSeconds(seconds: number) {
  const total = Math.round(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m ? `${m}:${String(s).padStart(2, "0")}` : `${s}s`;
}

/** "1920×1080 · 30 fps · 0:10" */
export const compDetails = (comp: AepComp) =>
  `${comp.width}×${comp.height} · ${fps(comp.frameRate)} fps · ${formatSeconds(comp.duration)}`;

/**
 * Comps for the picker: the top-level ones (no other comp uses them, so likely final renders),
 * longest first, then the precomps grouped by the bin they sit in.
 */
export function groupComps(comps: AepComp[]): { title: string; comps: AepComp[] }[] {
  const top = comps.filter((c) => c.usedIn === 0).sort((a, b) => b.duration - a.duration);
  const groups: { title: string; comps: AepComp[] }[] = [];
  if (top.length) groups.push({ title: "Top-Level Comps", comps: top });

  const byFolder = new Map<string, AepComp[]>();
  for (const comp of comps.filter((c) => c.usedIn > 0)) {
    byFolder.set(comp.folder, [...(byFolder.get(comp.folder) ?? []), comp]);
  }
  for (const [folder, items] of byFolder) {
    groups.push({ title: folder ? `Precomps · ${folder}` : "Precomps", comps: items });
  }
  return groups;
}

/** aerender picks a comp by name, so a name used twice can't be rendered on its own. */
export const isNameUnique = (comps: AepComp[], name: string) => comps.filter((c) => c.name === name).length === 1;

/**
 * Why this After Effects can't open the project, or null when it can (or when either version is unknown).
 * After Effects opens projects saved by older versions, never newer ones.
 */
export function versionProblem(
  project: Pick<Project, "major" | "savedWith">,
  appMajor: number | null,
  appName: string,
) {
  if (project.major === null || appMajor === null) return null;
  if (project.major <= appMajor) return null;
  return `Saved with After Effects ${project.savedWith ?? project.major}, newer than ${appName}. Pick a newer After Effects.`;
}

/** "01 Render → HQ.mp4" for each queued item. */
export function queueLines(queue: RenderQueueItem[]) {
  return queue.map((item) => {
    const name = item.compName ?? `Comp ${item.compId}`;
    return item.outputFile ? `${name} → ${item.outputFile}` : name;
  });
}
