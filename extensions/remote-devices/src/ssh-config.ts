import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseSshConfig, SshConfigHost } from "./ssh-config-logic";

export type { SshConfigHost };
export { findSshConfigHost } from "./ssh-config-logic";

export async function readSshConfigHosts(
  enabled = true,
): Promise<SshConfigHost[]> {
  if (!enabled) return [];

  const configPath = path.join(os.homedir(), ".ssh", "config");
  try {
    const content = await readFile(configPath, "utf8");
    return parseSshConfig(content);
  } catch {
    return [];
  }
}
