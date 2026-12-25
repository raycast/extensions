import * as fs from "node:fs";
import * as path from "node:path";
import { findInstallations, VsInstallation } from "../vs/vswhere";
import { findTools, Tools } from "./tools";

const FILE_NAME = "tools.json";
const VERSION = 1;

/** The lookup is redone when it is older than this, and on every manual refresh. */
export const MACHINE_TOOLS_MAX_AGE_MS = 24 * 60 * 60_000;

/** What is installed: Visual Studio (Windows) and the other programs actions use. */
export interface MachineTools {
  builtMs: number;
  visualStudios: VsInstallation[];
  tools: Tools;
}

/** Looks everything up: vswhere (Windows) and the program search. */
export async function detectMachineTools(now = Date.now()): Promise<MachineTools> {
  return { builtMs: now, visualStudios: await findInstallations(), tools: findTools() };
}

/** tools.json in `directory`, or null when it is missing, unreadable or from another version. */
export function readMachineTools(directory: string): MachineTools | null {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(directory, FILE_NAME), "utf8"));
    if (data?.version !== VERSION || !Array.isArray(data.visualStudios) || typeof data.tools !== "object") {
      return null;
    }
    return { builtMs: Number(data.builtMs) || 0, visualStudios: data.visualStudios, tools: data.tools };
  } catch {
    return null;
  }
}

export function saveMachineTools(directory: string, value: MachineTools): void {
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, FILE_NAME);
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify({ version: VERSION, ...value }));
  fs.renameSync(temp, file);
}

export interface MachineToolsOptions {
  /** Look up again even when the saved lookup is recent. */
  force?: boolean;
  now?: number;
  detect?: (now: number) => Promise<MachineTools>;
}

/** The saved lookup when it is recent enough, else a new one (saved). */
export async function loadMachineTools(directory: string, options: MachineToolsOptions = {}): Promise<MachineTools> {
  const now = options.now ?? Date.now();
  const saved = options.force ? null : readMachineTools(directory);
  if (saved && now - saved.builtMs < MACHINE_TOOLS_MAX_AGE_MS && now >= saved.builtMs) {
    return saved;
  }
  const detected = await (options.detect ?? detectMachineTools)(now);
  saveMachineTools(directory, detected);
  return detected;
}
