import { execFile } from "child_process";
import { parse } from "plist";
import { promisify } from "util";
import { APP_BUNDLE_ID, DEFAULTS_BIN } from "./constants";

const execFileAsync = promisify(execFile);

/** Vorssaint's preferences, keyed as the app stores them. */
export type VorssaintDefaults = Record<string, unknown>;

/**
 * Reads a preferences domain (or a plist file path) through `defaults`, which
 * asks the preferences daemon and so sees values the app has not flushed to
 * disk yet. A domain that does not exist comes back as an empty object.
 */
export async function readDefaults(
  domain: string = APP_BUNDLE_ID,
  defaultsBin: string = DEFAULTS_BIN,
): Promise<VorssaintDefaults> {
  const { stdout } = await execFileAsync(defaultsBin, ["export", domain, "-"], {
    timeout: 5000,
    maxBuffer: 32 * 1024 * 1024,
  });
  return parseDefaults(stdout);
}

export function parseDefaults(xml: string): VorssaintDefaults {
  const value: unknown = parse(xml);
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Vorssaint's preferences are not a dictionary.");
  }
  return value as VorssaintDefaults;
}

/** The stored boolean, or undefined when the key is absent or not a boolean. */
export function boolValue(
  defaults: VorssaintDefaults,
  key: string,
): boolean | undefined {
  const value = defaults[key];
  return typeof value === "boolean" ? value : undefined;
}

export function stringValue(
  defaults: VorssaintDefaults,
  key: string,
): string | undefined {
  const value = defaults[key];
  return typeof value === "string" ? value : undefined;
}
