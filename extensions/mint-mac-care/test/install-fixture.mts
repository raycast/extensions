import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { InstallTools, RunTool } from "../src/install-mint.ts";

// A Mac in a temp folder for the DMG install (review 12-03): Applications, a Trash, the extension's support folder
// and a mounted "DMG" holding a Mint.app of a chosen version. The module under test is the real one; only the
// system's side is stood in for: the network (`serve`), hdiutil, codesign and spctl (their answers), ditto (a real
// copy, inside the temp folder) and plutil (the real one, reading the temp Info.plist). Nothing outside the temp
// folder is touched, nothing is mounted.

export function infoPlist(version: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>CFBundleShortVersionString</key><string>${version}</string></dict></plist>
`;
}

/** A folder shaped like Mint.app, saying `version`, with a marker file naming it. */
export function fakeApp(at: string, version: string): void {
  mkdirSync(join(at, "Contents"), { recursive: true });
  writeFileSync(join(at, "Contents", "Info.plist"), infoPlist(version));
  writeFileSync(join(at, "Contents", "marker"), version);
}

/** The version the marker in an app folder names; undefined when there is no app. */
export function appVersion(at: string): string | undefined {
  const marker = join(at, "Contents", "marker");
  return existsSync(marker) ? readFileSync(marker, "utf8") : undefined;
}

/** The DMG's bytes: 1.2 MB (the module refuses anything under 1 MB), the same every time. */
export function dmgBytes(size = 1_200_000): Buffer {
  const bytes = Buffer.alloc(size);
  for (let index = 0; index < size; index++) bytes[index] = index % 251;
  return bytes;
}

export const sha256 = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");

/** One request the stub server saw: its Range and If-Range headers. */
export type Seen = { range?: string; ifRange?: string };

/**
 * The website's DMG route as the module sees it: 200 with the bytes, their sha256 as the ETag and their length; a
 * `Range: bytes=N-` with an `If-Range` naming that ETag gets 206 with the rest (as `website/functions/Mint.dmg.js`).
 * `body(start, attempt)` may replace the stream an answer carries (a stall, a drop).
 */
export function serve(
  bytes: Buffer,
  options: {
    seen?: Seen[];
    body?: (start: number, attempt: number) => ReadableStream<Uint8Array> | undefined;
    etag?: string;
    status?: number;
    delayMs?: number;
  } = {},
): typeof fetch {
  let attempt = 0;
  return (async (_url: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    const range = headers.get("range") ?? undefined;
    const ifRange = headers.get("if-range") ?? undefined;
    options.seen?.push({ range, ifRange });
    const index = attempt++;
    if (options.delayMs) await new Promise((resolve) => setTimeout(resolve, options.delayMs));
    if (init?.signal?.aborted) throw new DOMException("aborted", "AbortError");
    const etag = options.etag ?? `"${sha256(bytes)}"`;
    if (options.status) return new Response("", { status: options.status });
    const match = /^bytes=(\d+)-$/.exec(range ?? "");
    const start = match && ifRange === etag ? Number(match[1]) : 0;
    const part = bytes.subarray(start);
    const stream = options.body?.(start, index) ?? streamOf(part, init?.signal ?? undefined);
    const answer = new Headers({ etag, "content-length": String(part.length) });
    if (start > 0) answer.set("content-range", `bytes ${start}-${bytes.length - 1}/${bytes.length}`);
    return new Response(stream, { status: start > 0 ? 206 : 200, headers: answer });
  }) as typeof fetch;
}

/** `bytes` in 100 KB chunks. */
export function streamOf(bytes: Buffer, signal?: AbortSignal): ReadableStream<Uint8Array> {
  let offset = 0;
  return new ReadableStream({
    pull(controller) {
      if (signal?.aborted) return controller.error(new DOMException("aborted", "AbortError"));
      if (offset >= bytes.length) return controller.close();
      controller.enqueue(new Uint8Array(bytes.subarray(offset, offset + 100_000)));
      offset += 100_000;
    },
  });
}

/** `bytes[0..until)` and then nothing, ever, until the reader is cancelled: a connection that stalled. */
export function stallAfter(bytes: Buffer, until: number): ReadableStream<Uint8Array> {
  let sent = false;
  return new ReadableStream({
    pull(controller) {
      if (sent) return new Promise(() => undefined);
      sent = true;
      controller.enqueue(new Uint8Array(bytes.subarray(0, until)));
    },
  });
}

/** `bytes[start..start+count)` and then the connection closes early (a drop with no error). */
export function dropAfter(bytes: Buffer, start: number, count: number): ReadableStream<Uint8Array> {
  return streamOf(bytes.subarray(start, start + count));
}

const realRun: RunTool = (file, args, timeout) =>
  new Promise((resolve) => {
    execFile(file, args, { timeout }, (error, stdout, stderr) =>
      resolve({ ok: !error, out: `${stdout ?? ""}${stderr ?? ""}` }),
    );
  });

export type FakeMac = {
  root: string;
  applications: string;
  appPath: string;
  trash: string;
  folder: string;
  mount: string;
  /** Every system tool the module ran, in order: `<tool> <first arg> <last arg>`. */
  calls: string[];
  tools: Partial<InstallTools>;
};

/**
 * A Mac with Applications (holding Mint `installed`, when given), a Trash, a support folder and a DMG holding Mint
 * `dmgVersion`. `signed(path)` and `spctl(path)` answer for codesign and spctl; `rename` may fail a chosen call.
 */
export function fakeMac(
  options: {
    installed?: string;
    dmgVersion?: string;
    signed?: (path: string) => boolean;
    spctl?: (path: string) => { ok: boolean; out: string };
    rename?: (from: string, to: string, call: number) => void;
    fetch?: typeof fetch;
    bytes?: Buffer;
  } = {},
): FakeMac {
  const root = mkdtempSync(join(tmpdir(), "mint-fake-mac-"));
  const applications = join(root, "Applications");
  const trash = join(root, "Trash");
  const folder = join(root, "support");
  const mount = join(root, "Volumes", "Mint");
  for (const dir of [applications, trash, folder, mount]) mkdirSync(dir, { recursive: true });
  const appPath = join(applications, "Mint.app");
  if (options.installed) fakeApp(appPath, options.installed);
  fakeApp(join(mount, "Mint.app"), options.dmgVersion ?? "1.2.7");
  const calls: string[] = [];
  let renames = 0;
  const run: RunTool = async (file, args, timeout) => {
    const tool = file.split("/").pop() ?? file;
    calls.push(`${tool} ${args[0]} ${args[args.length - 1]}`);
    if (tool === "hdiutil") {
      if (args[0] === "attach") {
        return { ok: true, out: `<dict><key>mount-point</key><string>${mount}</string></dict>` };
      }
      return { ok: true, out: "" };
    }
    if (tool === "codesign") return { ok: (options.signed ?? (() => true))(args[args.length - 1]), out: "" };
    if (tool === "spctl") {
      const app = args[args.length - 1];
      return (
        options.spctl?.(app) ?? {
          ok: true,
          out: `${app}: accepted\nsource=Notarized Developer ID\norigin=Developer ID Application: DZG Studio LLC (DRV5ZMT5U8)\n`,
        }
      );
    }
    if (tool === "ditto") {
      cpSync(args[0], args[1], { recursive: true });
      return { ok: true, out: "" };
    }
    if (tool === "plutil") return realRun(file, args, timeout);
    return { ok: false, out: `unexpected ${file}` };
  };
  const rename = (from: string, to: string) => {
    renames += 1;
    calls.push(`rename ${from} ${to}`);
    options.rename?.(from, to, renames);
    renameSync(from, to);
  };
  const tools: Partial<InstallTools> = { run, rename, fetch: options.fetch ?? serve(options.bytes ?? dmgBytes()) };
  return { root, applications, appPath, trash, folder, mount, calls, tools };
}

/** An error as fs raises it, with its code. */
export function fsError(code: string): NodeJS.ErrnoException {
  const error = new Error(`${code}: fake`) as NodeJS.ErrnoException;
  error.code = code;
  return error;
}
