import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Readings, Key } from "./model.mts";

const hour = 3600000,
  day = 24 * hour;
export function parseReset(text: string, at: number, short: boolean) {
  const m = /^Resets (?:(?:([A-Za-z]{3}) (\d{1,2}) at )?)(\d{1,2})(?::(\d\d))?\s*(am|pm) \(Asia\/Shanghai\)$/i.exec(
    text,
  );
  if (!m || short === Boolean(m[1]) || +m[3] < 1 || +m[3] > 12 || +(m[4] ?? 0) > 59) return;
  const local = new Date(at + 8 * hour);
  const month = m[1]
    ? "jan feb mar apr may jun jul aug sep oct nov dec".split(" ").indexOf(m[1].toLowerCase())
    : local.getUTCMonth();
  const date = +(m[2] || local.getUTCDate());
  if (month < 0 || date < 1 || date > 31) return;
  const year = local.getUTCFullYear() + (local.getUTCMonth() === 11 && month === 0 ? 1 : 0);
  const h = (+m[3] % 12) + (m[5].toLowerCase() === "pm" ? 12 : 0);
  let end = Date.UTC(year, month, date, h - 8, Number(m[4] || 0));
  if (new Date(end + 8 * hour).getUTCDate() !== date) return;
  if (short && end < at) end += day;
  if (end <= at || end > at + (short ? 5 * hour : 7 * day) + 60000) return;
  return end;
}

export function parseClaude(output: string, at: number) {
  const values: Readings = {};
  let key: Key | undefined, used: number | undefined;
  for (const row of output.trim().split(/\r?\n/)) {
    if (/^Current /.test(row)) {
      key =
        row === "Current session"
          ? "short"
          : row === "Current week (all models)"
            ? "weekly"
            : row === "Current week (Fable)"
              ? "fable"
              : undefined;
      used = undefined;
    } else if (/^\d{1,3}% used$/.test(row)) {
      used = parseInt(row, 10);
    } else if (key && used !== undefined && used <= 100 && /^Resets /.test(row)) {
      const end = parseReset(row, at, key === "short");
      // Screen-reader mode sometimes prints a cached number before a refreshed one.
      if (end) values[key] = { at, used, end };
      used = undefined;
    }
  }
  return values;
}

export function readClaude(assets: string, binary: string, onFailure?: (note: string) => void): Promise<Readings> {
  return new Promise((resolve) => {
    const cwd = join(homedir(), "Library/Application Support/Reset Countdown/Claude Usage");
    execFile(
      "/usr/bin/expect",
      ["-f", join(assets, "check-claude.exp"), binary],
      {
        cwd,
        env: {
          HOME: homedir(),
          PWD: cwd,
          SHELL: "/bin/zsh",
          USER: process.env.USER || homedir().split("/").pop(),
          PATH: "/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:/usr/local/bin",
        },
        timeout: 21000,
        maxBuffer: 8192,
        encoding: "utf8",
      },
      (err, stdout) => {
        const result = parseClaude(stdout, Date.now());
        if (!Object.keys(result).length) onFailure?.(err ? "CLI " + (err.code ?? "timeout") : "No matching windows");
        resolve(result);
      },
    );
  });
}
