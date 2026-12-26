import { PROVIDER_META, type ExtensionPrefs, type QuotaWindow } from "../types";
import { runCli } from "../utils/credentials";
import { makePercentWindow } from "../utils/format";
import type { FetchResult } from "./claude";

const ANSI_REGEX = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*[a-zA-Z]`, "g");

function stripAnsi(text: string): string {
  return text.replace(ANSI_REGEX, "");
}

function parseAgyUsageOutput(raw: string): QuotaWindow[] {
  const clean = stripAnsi(raw);
  const windows: QuotaWindow[] = [];
  const lines = clean
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    // Match lines containing a percentage and a meaningful label (e.g. "5-hour: 34% used", "Weekly remaining: 68%", "Gemini Pro 72%")
    const pctMatch = line.match(/(\d{1,3}(?:\.\d+)?)\s*%/);
    if (!pctMatch) continue;

    const num = Number(pctMatch[1]);
    if (!Number.isFinite(num) || num < 0 || num > 100) continue;

    const lower = line.toLowerCase();
    const isRemaining = /\b(left|remaining|avail(?:able)?)\b/.test(lower);
    const usedPercent = isRemaining ? 100 - num : num;

    let label = "Quota";
    let id = `agy-${windows.length}`;
    if (/\b5\s*h|five[- ]?hour|session/.test(lower)) {
      label = "5h";
      id = "5h";
    } else if (/\bweek|7\s*d/.test(lower)) {
      label = "7d";
      id = "7d";
    } else if (/\bday|daily|24\s*h/.test(lower)) {
      label = "Daily";
      id = "daily";
    } else if (/\bmonth|30\s*d/.test(lower)) {
      label = "Monthly";
      id = "monthly";
    } else {
      const prefix = line.split(/[:|–-]/)[0]?.trim();
      if (prefix && prefix.length <= 24) {
        label = prefix;
        id = prefix.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      }
    }

    if (windows.some((w) => w.id === id)) continue;

    windows.push(
      makePercentWindow({
        id,
        label,
        fullLabel: line.slice(0, 80),
        usedPercent,
        primary: windows.length === 0,
      }),
    );

    if (windows.length >= 4) break;
  }

  return windows;
}

export async function fetchAntigravityUsage(prefs: ExtensionPrefs): Promise<FetchResult> {
  const meta = PROVIDER_META.antigravity;

  if (prefs.enableAgyCli === false) {
    return {
      usage: {
        ...meta,
        status: "unconfigured",
        windows: [],
        message:
          "Automatic `agy` CLI check is disabled. Add a manual entry in the Dashboard or enable it in Preferences.",
      },
    };
  }

  // Uses only the documented official CLI command (`agy -p /usage`) — never scrapes OAuth tokens.
  const out = await runCli("agy", ["-p", "/usage"], 9000);
  if (!out || (!out.stdout.trim() && !out.stderr.trim())) {
    return {
      usage: {
        ...meta,
        status: "unconfigured",
        windows: [],
        message: meta.setupHint,
      },
    };
  }

  const windows = parseAgyUsageOutput(`${out.stdout}\n${out.stderr}`);
  if (windows.length === 0) {
    return {
      usage: {
        ...meta,
        status: "error",
        source: "local-cli",
        windows: [],
        message:
          "Google/Antigravity returned no parseable quota output from `agy -p /usage`. Add a manual entry in the Dashboard if needed.",
      },
    };
  }

  return {
    usage: {
      ...meta,
      status: "ok",
      source: "local-cli",
      windows,
      updatedAt: Date.now(),
    },
  };
}
