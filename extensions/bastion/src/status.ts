import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

// What the Bastion app writes for this extension. It holds preset and limit names, never the
// sites they block, and nothing about emergency passes.
// Must match Packages/BastionCore/Sources/BastionCore/Integrations/IntegrationStatus.swift.
export interface BastionSession {
  presetName?: string;
  isLocked: boolean;
  /** ISO 8601. */
  endTime: string;
  isEndingEarly: boolean;
}

export interface BastionPreset {
  id: string;
  name: string;
  minutes: number;
  isLocked: boolean;
}

export interface BastionLimit {
  name: string;
  unit: "minutes" | "opens";
  used: number;
  allowed: number;
  isUsedUp: boolean;
}

export interface BastionStatus {
  version: number;
  linkScheme: string;
  session?: BastionSession;
  presets: BastionPreset[];
  limits: BastionLimit[];
}

export interface Bastion {
  status: BastionStatus;
  /** The token start links must carry. */
  token: string;
}

/** Bastion is not installed, its Raycast integration is off, or it has not written its files yet. */
export class IntegrationOffError extends Error {
  constructor() {
    super("Install Bastion, then turn on Settings › Integrations › Raycast.");
    this.name = "IntegrationOffError";
  }
}

// Must match Bastion/Integrations/IntegrationFiles.swift: the installed app's folder first,
// then a Debug build's.
const folders = ["Integration", "Integration-dev"].map((name) =>
  join(homedir(), "Library", "Application Support", "Bastion", name),
);

/** The newest status and the token, from the first folder that has both. */
export async function loadBastion(): Promise<Bastion> {
  for (const folder of folders) {
    let statusText: string;
    let token: string;
    try {
      statusText = await readFile(join(folder, "status.json"), "utf8");
      token = (await readFile(join(folder, "token"), "utf8")).trim();
    } catch (error) {
      if (isMissingFile(error)) {
        continue;
      }
      throw error;
    }
    return { status: JSON.parse(statusText) as BastionStatus, token };
  }
  throw new IntegrationOffError();
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/** Where to get Bastion, for people who installed this extension first. */
export const bastionURL = "https://github.com/Vractos/Bastion";
