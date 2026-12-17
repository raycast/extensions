import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface Config {
  /** Phone number of the linked account, e.g. +4917612345678. */
  account: string;
  /** Path to the signal-cli executable. */
  signalCli: string;
  /** signal-cli data directory (holds the account keys and downloaded attachments). */
  signalDataDir: string;
}

export const CONFIG_PATH =
  process.env.RAYCAST_SIGNAL_CONFIG ?? join(homedir(), ".config", "raycast-signal", "config.json");

export function defaultSignalDataDir(): string {
  const xdg = process.env.XDG_DATA_HOME;
  return join(xdg && xdg.length > 0 ? xdg : join(homedir(), ".local", "share"), "signal-cli");
}

export function loadConfig(path = CONFIG_PATH): Config {
  if (!existsSync(path)) {
    throw new Error(`Config not found at ${path}. Open "Set up Signal" to link this Mac.`);
  }
  const raw = JSON.parse(readFileSync(path, "utf8")) as Partial<Config>;
  if (!raw.account) throw new Error(`"account" missing in ${path}`);
  return {
    account: raw.account,
    signalCli: raw.signalCli ?? "/opt/homebrew/bin/signal-cli",
    signalDataDir: raw.signalDataDir ?? defaultSignalDataDir(),
  };
}

/** The account's ACI (UUID), read from signal-cli's accounts.json. */
export function readAccountUuid(cfg: Config): string | undefined {
  const file = join(cfg.signalDataDir, "data", "accounts.json");
  if (!existsSync(file)) return undefined;
  const data = JSON.parse(readFileSync(file, "utf8")) as { accounts?: { number?: string; uuid?: string }[] };
  return data.accounts?.find((a) => a.number === cfg.account)?.uuid;
}

/** This device's id within the account (1 is the phone), read from signal-cli's account file. */
export function readDeviceId(cfg: Config): number | undefined {
  try {
    const dir = join(cfg.signalDataDir, "data");
    const data = JSON.parse(readFileSync(join(dir, "accounts.json"), "utf8")) as {
      accounts?: { number?: string; path?: string }[];
    };
    const path = data.accounts?.find((a) => a.number === cfg.account)?.path;
    if (!path) return undefined;
    const account = JSON.parse(readFileSync(join(dir, path), "utf8")) as { deviceId?: number };
    return typeof account.deviceId === "number" ? account.deviceId : undefined;
  } catch {
    return undefined;
  }
}
