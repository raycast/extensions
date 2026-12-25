import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Image } from "@raycast/api";

const icons = new Map<string, { app: string; asset: string; dark?: string }>([
  ["Codex", { app: "Codex.app", asset: "openai-black.svg", dark: "openai-white.svg" }],
  ["Claude Code", { app: "Claude.app", asset: "claude-rounded.svg" }],
  ["Pi", { app: "Pi.app", asset: "pi-favicon.svg" }],
]);

export function agentIcon(
  name: string,
  assetsPath: string,
  exists: (path: string) => boolean = existsSync,
): Image.ImageLike {
  const icon = icons.get(name);
  if (!icon) return "rex.png";
  const { asset, dark, app } = icon;
  if (exists(join(assetsPath, asset)) && (!dark || exists(join(assetsPath, dark)))) {
    return dark ? { source: { light: asset, dark } } : asset;
  }
  for (const directory of ["/Applications", join(homedir(), "Applications")]) {
    const fileIcon = join(directory, app);
    if (exists(fileIcon)) return { fileIcon };
  }
  return "rex.png";
}
