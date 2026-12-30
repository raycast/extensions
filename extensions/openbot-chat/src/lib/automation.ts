import { existsSync, readFileSync } from "fs";
import path from "path";
import type { AutomationReadResult } from "./types";

export const OPENBOT_APP_PATH = "/Applications/OpenBot.app";

export const MAX_MESSAGE_BODY_BYTES = 32 * 1024;

export type AutomationFs = {
  exists: (filePath: string) => boolean;
  readText: (filePath: string) => string;
};

export const nodeAutomationFs: AutomationFs = {
  exists: existsSync,
  readText: (filePath) => readFileSync(filePath, "utf8"),
};

export function resolveAutomationDirectory(preference: string | undefined, home: string): string {
  const value = preference?.trim();
  if (!value || value === "~") {
    if (value === "~") return home;
    return path.join(home, "Library", "Application Support", "OpenBot", "automation");
  }
  if (value.startsWith("~/")) {
    return path.join(home, value.slice(2));
  }
  return value;
}

export type LoopbackUrlResult =
  { ok: true; baseUrl: string } | { ok: false; issue: "unsafe-url" | "automation-unavailable" };

export function parseLoopbackBaseUrl(raw: string): LoopbackUrlResult {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, issue: "automation-unavailable" };

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { ok: false, issue: "automation-unavailable" };
  }

  const loopback = url.protocol === "http:" && url.hostname === "127.0.0.1" && !url.username && !url.password;
  if (!loopback) return { ok: false, issue: "unsafe-url" };
  if ((url.pathname !== "/" && url.pathname !== "") || url.search || url.hash) {
    return { ok: false, issue: "unsafe-url" };
  }

  const port = Number(url.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return { ok: false, issue: "unsafe-url" };
  }

  return { ok: true, baseUrl: `http://127.0.0.1:${port}` };
}

export function readAutomationFiles(input: {
  automationDir: string;
  appInstalled: boolean;
  fs: AutomationFs;
}): AutomationReadResult {
  let directoryExists = false;
  try {
    directoryExists = input.fs.exists(input.automationDir);
  } catch {
    directoryExists = false;
  }

  if (!directoryExists) {
    return { ok: false, issue: input.appInstalled ? "automation-unavailable" : "not-installed" };
  }

  let urlRaw: string;
  try {
    urlRaw = input.fs.readText(path.join(input.automationDir, "url"));
  } catch {
    return { ok: false, issue: "automation-unavailable" };
  }

  const base = parseLoopbackBaseUrl(urlRaw);
  if (!base.ok) return { ok: false, issue: base.issue };

  let tokenRaw: string;
  try {
    tokenRaw = input.fs.readText(path.join(input.automationDir, "token"));
  } catch {
    return { ok: false, issue: "automation-unavailable" };
  }

  const token = tokenRaw.trim();
  if (!token) return { ok: false, issue: "automation-unavailable" };

  return { ok: true, baseUrl: base.baseUrl, token };
}
