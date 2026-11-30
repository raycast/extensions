import fs from "node:fs/promises";
import path from "node:path";
import { BRIDGE_PLUGIN_SOURCE, BRIDGE_WORKSPACE_CONFIG } from "./bridge-plugin.ts";

export interface EnsuredWorkspace {
  workspaceDir: string;
  configPath: string;
  pluginPath: string;
  updated: boolean;
}

async function writeFileIfChanged(filePath: string, content: string): Promise<boolean> {
  try {
    const existing = await fs.readFile(filePath, "utf8");
    if (existing === content) return false;
  } catch {
    // File does not exist yet
  }
  await fs.writeFile(filePath, content, "utf8");
  return true;
}

/**
 * Ensures Raycast's isolated OpenCode workspace and location-local bridge plugin exist
 * and are up to date, writing only when file contents differ to avoid plugin reload churn.
 */
export async function ensureWorkspace(supportPath: string): Promise<EnsuredWorkspace> {
  const workspaceDir = path.join(supportPath, "opencode-workspace");
  const pluginsDir = path.join(workspaceDir, ".opencode", "plugins");
  const configPath = path.join(workspaceDir, "opencode.json");
  const pluginPath = path.join(pluginsDir, "raycast-bridge.js");

  await fs.mkdir(pluginsDir, { recursive: true });
  const configUpdated = await writeFileIfChanged(configPath, BRIDGE_WORKSPACE_CONFIG);
  const pluginUpdated = await writeFileIfChanged(pluginPath, BRIDGE_PLUGIN_SOURCE);

  return {
    workspaceDir,
    configPath,
    pluginPath,
    updated: configUpdated || pluginUpdated,
  };
}
