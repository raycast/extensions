import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import {
  DiskSpaceError,
  RESUME_NOTE,
  WebPageAnswerError,
  WEB_PAGE_MESSAGE,
  downloadDirectFile,
  parseContentRange,
} from "../src/lib/direct-download";
import { quarantineValue, zoneIdentifier } from "../src/lib/download-mark";
import { AbortError, PausedError } from "../src/lib/run";
import { BlockedAddressError } from "../src/lib/safe-fetch";
import { isSiteBlock } from "../src/lib/site-block";

// Every request goes to the server this file starts on 127.0.0.1; the guard is told to let exactly that address
// through, as the other safe-fetch callers' tests do.

type Seen = { path: string; range?: string; ifRange?: string };
type Behaviour = {
  /** The file served now, its ETag and Last-Modified (undefined: not sent). */
  body: Buffer;
  etag?: string;
  lastModified?: string;
  /** Cut the connection after this many bytes of the body, for the next `cuts` answers. */
  cutAfter?: number;
  cuts?: number;
  /** Send this many bytes of the body and then nothing more, once. */
  stallAfter?: number;
  ignoreRange?: boolean;
  /** Answer a Range request with a range that starts here instead. */
  rangeFrom?: number;
  /** Answer every request (or the next `statusTimes`) with this status. */
  status?: number;
  statusTimes?: number;
  contentType?: string;
  disposition?: string;
  gzip?: boolean;
  /** Honour Range whatever If-Range says (a server that ignores it). */
  ignoreIfRange?: boolean;
  /** Name `*` as a 206's total, send no length and end after this many bytes of the range, cleanly. */
  starShortAfter?: number;
  /** Answer every request (Range or not) with a 206 of at most this many bytes. */
  capChunk?: number;
  /** Redirect the link to a "signed" address. */
  redirect?: boolean;
  /** Bytes per write, and the pause between writes (ms). */
  chunk?: number;
  delayMs?: number;
};

let server: http.Server;
let port = 0;
let behaviour: Behaviour;
let seen: Seen[] = [];
let dir: string;
let folder: string;
let jobDir: string;

const allow = { allowAddress: (ip: string) => ip === "127.0.0.1" };
const url = (p = "/files/data.bin") => `http://127.0.0.1:${port}${p}`;
const sha = (b: Buffer) => crypto.createHash("sha256").update(b).digest("hex");
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const fast = { waitsMs: [5, 5, 5, 5, 5], idleMs: 300 };

function serve(req: http.IncomingMessage, res: http.ServerResponse) {
  const b = behaviour;
  seen.push({
    path: req.url ?? "",
    range: req.headers.range as string | undefined,
    ifRange: req.headers["if-range"] as string | undefined,
  });
  if (b.redirect && !req.url?.startsWith("/signed/")) {
    res.writeHead(302, { location: `/signed/${seen.length}/data.bin` });
    return res.end();
  }
  if (b.status && (b.statusTimes === undefined || b.statusTimes > 0)) {
    if (b.statusTimes !== undefined) b.statusTimes--;
    res.writeHead(b.status, { "content-type": "text/plain" });
    return res.end("no");
  }
  const headers: http.OutgoingHttpHeaders = { "content-type": b.contentType ?? "application/octet-stream" };
  if (b.etag) headers.etag = b.etag;
  if (b.lastModified) headers["last-modified"] = b.lastModified;
  if (b.disposition) headers["content-disposition"] = b.disposition;
  headers["accept-ranges"] = "bytes";
  let body = b.body;
  let status = 200;
  const range = /^bytes=(\d+)-$/.exec(String(req.headers.range ?? ""));
  const validatorOk =
    b.ignoreIfRange || !req.headers["if-range"] || req.headers["if-range"] === (b.etag ?? b.lastModified);
  if (b.capChunk) {
    const start = range ? Number(range[1]) : 0;
    if (start >= b.body.length) {
      res.writeHead(416, { "content-range": `bytes */${b.body.length}` });
      return res.end();
    }
    const end = Math.min(b.body.length, start + b.capChunk) - 1;
    headers["content-range"] = `bytes ${start}-${end}/${b.body.length}`;
    headers["content-length"] = end - start + 1;
    res.writeHead(206, headers);
    return res.end(b.body.subarray(start, end + 1));
  }
  if (range && b.starShortAfter !== undefined) {
    const start = Number(range[1]);
    headers["content-range"] = `bytes ${start}-${b.body.length - 1}/*`;
    res.writeHead(206, headers);
    return res.end(b.body.subarray(start, start + b.starShortAfter));
  }
  if (range && !b.ignoreRange && validatorOk && !b.gzip) {
    const start = b.rangeFrom ?? Number(range[1]);
    if (start >= b.body.length) {
      res.writeHead(416, { "content-range": `bytes */${b.body.length}` });
      return res.end();
    }
    status = 206;
    headers["content-range"] = `bytes ${start}-${b.body.length - 1}/${b.body.length}`;
    body = b.body.subarray(start);
  }
  if (b.gzip) {
    body = zlib.gzipSync(body);
    headers["content-encoding"] = "gzip";
  }
  headers["content-length"] = body.length;
  res.writeHead(status, headers);
  const cut = b.cuts && b.cuts > 0 && b.cutAfter !== undefined ? b.cutAfter : undefined;
  if (cut !== undefined) b.cuts = (b.cuts ?? 0) - 1;
  const stall = b.stallAfter;
  b.stallAfter = undefined;
  const size = b.chunk ?? 16 * 1024;
  let at = 0;
  const pump = () => {
    if (res.destroyed) return;
    if (cut !== undefined && at >= cut) return res.socket?.destroy();
    if (stall !== undefined && at >= stall) return; // and nothing more: the client's idle timer ends it
    if (at >= body.length) return res.end();
    const end = Math.min(body.length, at + size, cut ?? Infinity, stall ?? Infinity);
    res.write(body.subarray(at, end));
    at = end;
    if (b.delayMs) setTimeout(pump, b.delayMs);
    else setImmediate(pump);
  };
  pump();
}

beforeAll(async () => {
  server = http.createServer(serve);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as { port: number }).port;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "direct-download-"));
  folder = path.join(dir, "Downloads");
  jobDir = path.join(dir, "job");
  fs.mkdirSync(folder);
  fs.mkdirSync(jobDir);
  seen = [];
  behaviour = { body: crypto.randomBytes(3 * 1024 * 1024 + 123), etag: '"v1"' };
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function run(extra: Partial<Parameters<typeof downloadDirectFile>[0]> = {}) {
  const controller = new AbortController();
  const pauser = new AbortController();
  const parts: (string | undefined)[] = [];
  const marked: string[] = [];
  const promise = downloadDirectFile({
    url: url(),
    folder,
    noteFile: path.join(jobDir, RESUME_NOTE),
    signal: controller.signal,
    pauseSignal: pauser.signal,
    fetch: allow,
    timing: fast,
    onPart: (p) => parts.push(p),
    mark: async (file) => void marked.push(file),
    ...extra,
  });
  return { promise, stop: () => controller.abort(), pause: () => pauser.abort(), parts, marked };
}

const files = () => fs.readdirSync(folder).sort();
const noteThere = () => fs.existsSync(path.join(jobDir, RESUME_NOTE));

describe("downloadDirectFile", () => {
  it("saves the whole file under its name, through a part that is gone at the end, and marks it", async () => {
    const r = run();
    const { filePath, bytes } = await r.promise;
    expect(filePath).toBe(path.join(folder, "data.bin"));
    expect(bytes).toBe(behaviour.body.length);
    expect(sha(fs.readFileSync(filePath))).toBe(sha(behaviour.body));
    expect(files()).toEqual(["data.bin"]);
    expect(noteThere()).toBe(false);
    expect(r.parts).toEqual([path.join(folder, "data.bin.part"), undefined]);
    expect(r.marked).toEqual([filePath]);
    expect(seen).toHaveLength(1);
    expect(seen[0].range).toBeUndefined();
  });

  it("goes on by itself where a cut connection stopped, with Range and If-Range", async () => {
    behaviour.cutAfter = 1024 * 1024;
    behaviour.cuts = 1;
    const { filePath } = await run().promise;
    expect(sha(fs.readFileSync(filePath))).toBe(sha(behaviour.body));
    expect(seen).toHaveLength(2);
    expect(seen[1].range).toMatch(/^bytes=\d+-$/);
    expect(Number(seen[1].range?.slice(6, -1))).toBeGreaterThan(0);
    expect(seen[1].ifRange).toBe('"v1"');
  });

  it("goes on after a stall", async () => {
    behaviour.stallAfter = 512 * 1024;
    const { filePath } = await run().promise;
    expect(sha(fs.readFileSync(filePath))).toBe(sha(behaviour.body));
    expect(seen[1].range).toBe(`bytes=${512 * 1024}-`);
  });

  it("keeps the part and the note on a pause, and a resume completes it from the part's size", async () => {
    behaviour.delayMs = 5;
    const first = run();
    await waitFor(() => (fs.statSync(path.join(folder, "data.bin.part"), { throwIfNoEntry: false })?.size ?? 0) > 1e6);
    first.pause();
    await expect(first.promise).rejects.toBeInstanceOf(PausedError);
    const partSize = fs.statSync(path.join(folder, "data.bin.part")).size;
    expect(noteThere()).toBe(true);
    behaviour.delayMs = undefined;
    const second = run();
    const { filePath } = await second.promise;
    expect(seen.at(-1)?.range).toBe(`bytes=${partSize}-`);
    expect(sha(fs.readFileSync(filePath))).toBe(sha(behaviour.body));
    expect(files()).toEqual(["data.bin"]);
  });

  it("starts over and ends as the new file when the file changed between pause and resume", async () => {
    behaviour.delayMs = 5;
    const first = run();
    await waitFor(() => (fs.statSync(path.join(folder, "data.bin.part"), { throwIfNoEntry: false })?.size ?? 0) > 1e6);
    first.pause();
    await expect(first.promise).rejects.toBeInstanceOf(PausedError);
    behaviour = { body: crypto.randomBytes(2 * 1024 * 1024), etag: '"v2"' };
    const { filePath } = await run().promise;
    expect(seen.at(-1)?.ifRange).toBe('"v1"');
    expect(sha(fs.readFileSync(filePath))).toBe(sha(behaviour.body));
  });

  it("starts over when the server ignores Range", async () => {
    behaviour.cutAfter = 1024 * 1024;
    behaviour.cuts = 1;
    behaviour.ignoreRange = true;
    const { filePath } = await run().promise;
    expect(seen[1].range).toBeDefined();
    expect(sha(fs.readFileSync(filePath))).toBe(sha(behaviour.body));
  });

  it("starts over without Range when a 206 starts elsewhere", async () => {
    behaviour.cutAfter = 1024 * 1024;
    behaviour.cuts = 1;
    behaviour.rangeFrom = 10;
    const done = run().promise;
    // The answer that starts elsewhere is asked again without Range: the server then serves it whole.
    await waitFor(() => seen.length >= 2);
    behaviour.rangeFrom = undefined;
    const { filePath } = await done;
    expect(seen[2].range).toBeUndefined();
    expect(sha(fs.readFileSync(filePath))).toBe(sha(behaviour.body));
  });

  it("takes a 416 for a part that is whole as complete, and starts over for one that is not", async () => {
    const whole = run();
    const { filePath } = await whole.promise;
    // A finished part left with its note (a worker that died as it renamed): put back as it was.
    fs.renameSync(filePath, `${filePath}.part`);
    fs.writeFileSync(
      path.join(jobDir, RESUME_NOTE),
      JSON.stringify({
        schema: 1,
        url: url(),
        partPath: `${filePath}.part`,
        finalPath: filePath,
        size: behaviour.body.length,
        etag: '"v1"',
        identity: true,
      }),
    );
    seen = [];
    const again = await run().promise;
    expect(seen).toHaveLength(1);
    expect(seen[0].range).toBe(`bytes=${behaviour.body.length}-`);
    expect(sha(fs.readFileSync(again.filePath))).toBe(sha(behaviour.body));

    // A part longer than the file is now (it shrank): 416, then the file whole.
    fs.renameSync(again.filePath, `${again.filePath}.part`);
    fs.writeFileSync(
      path.join(jobDir, RESUME_NOTE),
      JSON.stringify({
        schema: 1,
        url: url(),
        partPath: `${again.filePath}.part`,
        finalPath: again.filePath,
        size: behaviour.body.length + 5000,
        etag: '"v1"',
        identity: true,
      }),
    );
    seen = [];
    const third = await run().promise;
    expect(seen.map((s) => s.range === undefined)).toEqual([false, true]);
    expect(sha(fs.readFileSync(third.filePath))).toBe(sha(behaviour.body));
  });

  it("pauses itself as interrupted after every try when the server stays down, keeping the part", async () => {
    behaviour.cutAfter = 1024 * 1024;
    behaviour.cuts = 1;
    behaviour.status = undefined;
    const r = run();
    // From the second request on, the server is "down": 503 every time.
    await waitFor(() => seen.length >= 1 && fs.existsSync(path.join(folder, "data.bin.part")));
    behaviour.status = 503;
    const error = await r.promise.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PausedError);
    expect((error as PausedError).reason).toBe("interrupted");
    // What arrived before the cut (the last bytes sent may still have been on the way).
    const kept = fs.statSync(path.join(folder, "data.bin.part")).size;
    expect(kept).toBeGreaterThan(0);
    expect(kept).toBeLessThanOrEqual(1024 * 1024);
    expect(noteThere()).toBe(true);
    // The first request and the five tries after it.
    expect(seen).toHaveLength(6);
    behaviour.status = undefined;
    const { filePath } = await run().promise;
    expect(seen.at(-1)?.range).toBe(`bytes=${kept}-`);
    expect(sha(fs.readFileSync(filePath))).toBe(sha(behaviour.body));
  });

  it("fails plainly, leaving nothing, when nothing was downloaded before the server stayed down", async () => {
    behaviour.status = 503;
    const error = await run().promise.catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(PausedError);
    expect((error as Error).message).toBe(`HTTP 503 from 127.0.0.1`);
    expect(files()).toEqual([]);
    expect(noteThere()).toBe(false);
    expect(seen).toHaveLength(6);
  });

  it("fails at once on 429, in words a site block is known by, and removes the part", async () => {
    behaviour.cutAfter = 1024 * 1024;
    behaviour.cuts = 1;
    const r = run();
    await waitFor(() => seen.length >= 1);
    behaviour.status = 429;
    const error = (await r.promise.catch((e: unknown) => e)) as Error;
    expect(error.message).toBe("HTTP 429 from 127.0.0.1");
    expect(isSiteBlock(error.message)).toBe(true);
    expect(seen).toHaveLength(2);
    expect(files()).toEqual([]);
    expect(noteThere()).toBe(false);
  });

  it("refuses a web page answer, saving nothing", async () => {
    behaviour.contentType = "text/html; charset=utf-8";
    await expect(run().promise).rejects.toThrow(WEB_PAGE_MESSAGE);
    expect(files()).toEqual([]);
    expect(seen).toHaveLength(1);
  });

  it("removes the part and the note on a stop", async () => {
    behaviour.delayMs = 5;
    const r = run();
    await waitFor(() => fs.existsSync(path.join(folder, "data.bin.part")) && noteThere());
    r.stop();
    await expect(r.promise).rejects.toBeInstanceOf(AbortError);
    expect(files()).toEqual([]);
    expect(noteThere()).toBe(false);
  });

  it("ends a wait between tries at once on a stop or a pause", async () => {
    behaviour.cutAfter = 1024 * 1024;
    behaviour.cuts = 1;
    const waiting = run({ timing: { waitsMs: [60_000], idleMs: 300 } });
    // Cut after the first MiB: from then on it waits a minute before the next try.
    await waitFor(() => seen.length >= 1);
    await sleep(300);
    const started = Date.now();
    waiting.pause();
    await expect(waiting.promise).rejects.toBeInstanceOf(PausedError);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(fs.existsSync(path.join(folder, "data.bin.part"))).toBe(true);
    behaviour.cuts = 1;
    const stopping = run({ timing: { waitsMs: [60_000], idleMs: 300 } });
    await waitFor(() => seen.length >= 2);
    await sleep(300);
    expect(seen).toHaveLength(2);
    stopping.stop();
    await expect(stopping.promise).rejects.toBeInstanceOf(AbortError);
    expect(files()).toEqual([]);
  });

  it("keeps a hostile Content-Disposition inside the folder and never writes over a file", async () => {
    behaviour.disposition = `attachment; filename="../../evil.sh"`;
    fs.writeFileSync(path.join(folder, "evil.sh"), "mine");
    const { filePath } = await run().promise;
    expect(path.dirname(filePath)).toBe(folder);
    expect(path.basename(filePath)).toBe("evil (2).sh");
    expect(fs.readFileSync(path.join(folder, "evil.sh"), "utf8")).toBe("mine");
    expect(fs.readdirSync(dir).sort()).toEqual(["Downloads", "job"]);
  });

  it("takes the next free name when the final name was taken while it downloaded", async () => {
    behaviour.delayMs = 10;
    const r = run();
    await waitFor(() => (fs.statSync(path.join(folder, "data.bin.part"), { throwIfNoEntry: false })?.size ?? 0) > 0);
    fs.writeFileSync(path.join(folder, "data.bin"), "made meanwhile");
    const { filePath } = await r.promise;
    expect(path.basename(filePath)).toBe("data (2).bin");
    expect(fs.readFileSync(path.join(folder, "data.bin"), "utf8")).toBe("made meanwhile");
    expect(sha(fs.readFileSync(filePath))).toBe(sha(behaviour.body));
  });

  it("sends no If-Range for a weak ETag, and takes a 206 then only when its total is the size remembered", async () => {
    behaviour.etag = 'W/"weak"';
    behaviour.cutAfter = 1024 * 1024;
    behaviour.cuts = 1;
    const { filePath } = await run().promise;
    expect(seen[1].range).toBeDefined();
    expect(seen[1].ifRange).toBeUndefined();
    expect(sha(fs.readFileSync(filePath))).toBe(sha(behaviour.body));
  });

  it("starts over when, without a validator, the resumed answer's total differs from the size remembered", async () => {
    behaviour.etag = undefined;
    behaviour.delayMs = 5;
    const first = run();
    await waitFor(() => (fs.statSync(path.join(folder, "data.bin.part"), { throwIfNoEntry: false })?.size ?? 0) > 1e6);
    first.pause();
    await expect(first.promise).rejects.toBeInstanceOf(PausedError);
    behaviour = { body: crypto.randomBytes(3 * 1024 * 1024 + 999) };
    const { filePath } = await run().promise;
    expect(seen.map((s) => s.range === undefined).slice(-2)).toEqual([false, true]);
    expect(sha(fs.readFileSync(filePath))).toBe(sha(behaviour.body));
  });

  it("uses Last-Modified for If-Range when there is no strong ETag", async () => {
    behaviour.etag = undefined;
    behaviour.lastModified = "Wed, 21 Oct 2026 07:28:00 GMT";
    behaviour.cutAfter = 1024 * 1024;
    behaviour.cuts = 1;
    await run().promise;
    expect(seen[1].ifRange).toBe("Wed, 21 Oct 2026 07:28:00 GMT");
  });

  it("unpacks a transfer the server compressed anyway, and starts over instead of appending to it", async () => {
    const text = Buffer.from(
      Array.from({ length: 60_000 }, (_, i) => `${i},${crypto.randomBytes(6).toString("hex")}\n`).join(""),
    );
    behaviour = { body: text, etag: '"csv"', gzip: true, contentType: "text/csv", cutAfter: 4000, cuts: 1 };
    const { filePath } = await run({ url: url("/files/table.csv") }).promise;
    expect(fs.readFileSync(filePath).equals(text)).toBe(true);
    expect(seen[1].range).toBeUndefined();
  });

  it("keeps a .gz sent as gzip as it is", async () => {
    const inner = Buffer.from("tar bytes ".repeat(1000));
    behaviour = { body: inner, etag: '"gz"', gzip: true, contentType: "application/gzip" };
    const { filePath } = await run({ url: url("/files/data.tar.gz") }).promise;
    expect(zlib.gunzipSync(fs.readFileSync(filePath)).equals(inner)).toBe(true);
  });

  it("refuses at once when the disk lacks room for what is left, leaving nothing", async () => {
    const error = await run({ freeBytes: async () => 1024 }).promise.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DiskSpaceError);
    expect(files()).toEqual([]);
  });

  it("asks the original link again on a resume, not the address it redirected to", async () => {
    behaviour.redirect = true;
    behaviour.cutAfter = 1024 * 1024;
    behaviour.cuts = 1;
    const { filePath } = await run().promise;
    expect(seen.map((s) => (s.path.startsWith("/signed/") ? "signed" : s.path))).toEqual([
      "/files/data.bin",
      "signed",
      "/files/data.bin",
      "signed",
    ]);
    expect(seen[3].range).toBeDefined();
    // The name is the answering address's: it has an extension.
    expect(path.basename(filePath)).toBe("data.bin");
  });

  it("never reaches a local address without being told to", async () => {
    await expect(run({ fetch: {} }).promise).rejects.toBeInstanceOf(BlockedAddressError);
    expect(seen).toHaveLength(0);
    expect(files()).toEqual([]);
  });

  it("waits politely before the first request, and a stop ends that wait", async () => {
    const r = run({ politeWaitMs: 60_000 });
    await sleep(50);
    expect(seen).toHaveLength(0);
    r.stop();
    await expect(r.promise).rejects.toBeInstanceOf(AbortError);
  });
});

describe("the review's fixes to resuming", () => {
  async function pausedAt(): Promise<number> {
    behaviour.delayMs = 5;
    const first = run();
    await waitFor(() => (fs.statSync(path.join(folder, "data.bin.part"), { throwIfNoEntry: false })?.size ?? 0) > 5e5);
    first.pause();
    await expect(first.promise).rejects.toBeInstanceOf(PausedError);
    behaviour.delayMs = undefined;
    return fs.statSync(path.join(folder, "data.bin.part")).size;
  }

  it("starts over when a server that ignores If-Range sends the rest of a file with a new ETag", async () => {
    await pausedAt();
    // The same size: only the ETag tells the versions apart.
    behaviour = { body: crypto.randomBytes(behaviour.body.length), etag: '"v2"', ignoreIfRange: true };
    const { filePath } = await run().promise;
    expect(seen.slice(-2).map((x) => x.range === undefined)).toEqual([false, true]);
    expect(sha(fs.readFileSync(filePath))).toBe(sha(behaviour.body));
  });

  it("starts over when it ignores If-Range and only Last-Modified tells the versions apart", async () => {
    behaviour.etag = undefined;
    behaviour.lastModified = "Wed, 21 Oct 2026 07:28:00 GMT";
    await pausedAt();
    behaviour = {
      body: crypto.randomBytes(behaviour.body.length),
      lastModified: "Thu, 22 Oct 2026 07:28:00 GMT",
      ignoreIfRange: true,
    };
    const { filePath } = await run().promise;
    expect(seen.at(-2)?.ifRange).toBe("Wed, 21 Oct 2026 07:28:00 GMT");
    expect(sha(fs.readFileSync(filePath))).toBe(sha(behaviour.body));
  });

  it("starts over when it ignores If-Range and the file's total is another", async () => {
    await pausedAt();
    // Same ETag (a server that never changes it), another size.
    behaviour = { body: crypto.randomBytes(2 * 1024 * 1024 + 17), etag: '"v1"', ignoreIfRange: true };
    const { filePath } = await run().promise;
    expect(sha(fs.readFileSync(filePath))).toBe(sha(behaviour.body));
  });

  it("never renames a short body after a 206 whose total is *", async () => {
    const kept = await pausedAt();
    behaviour.starShortAfter = 100 * 1024;
    const r = run();
    await waitFor(() => seen.length >= 3);
    behaviour.starShortAfter = undefined;
    const { filePath } = await r.promise;
    expect(seen[1].range).toBe(`bytes=${kept}-`);
    expect(sha(fs.readFileSync(filePath))).toBe(sha(behaviour.body));
  });

  it("takes a file a server sends in capped 206 chunks, at once and without counting them as lost", async () => {
    behaviour.capChunk = 1024 * 1024 + 100;
    const { filePath } = await run({ timing: { waitsMs: [60_000], idleMs: 300 } }).promise;
    // Three chunks for 3 MiB and a bit, one right after the other.
    expect(seen.length).toBe(3);
    expect(sha(fs.readFileSync(filePath))).toBe(sha(behaviour.body));
  });

  it("ends the trying for a server that sends tiny chunks, keeping what arrived", async () => {
    behaviour.capChunk = 1000;
    const error = await run().promise.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PausedError);
    expect((error as PausedError).reason).toBe("interrupted");
    expect(seen.length).toBe(6);
  });

  it("fails at once on a name that can't be found, before anything arrived", async () => {
    const notFound = async () => {
      throw Object.assign(new Error("getaddrinfo ENOTFOUND files.example"), { code: "ENOTFOUND" });
    };
    const started = Date.now();
    const error = await run({
      url: "http://files.example/a.zip",
      fetch: { resolve: notFound },
      timing: { waitsMs: [60_000] },
    }).promise.catch((e: unknown) => e);
    expect((error as NodeJS.ErrnoException).code).toBe("ENOTFOUND");
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("goes on trying a name that can't be found once some of the file is in the part (offline reads the same)", async () => {
    let lookups = 0;
    let offline = false;
    const resolve = async () => {
      lookups++;
      if (offline) throw Object.assign(new Error("getaddrinfo ENOTFOUND"), { code: "ENOTFOUND" });
      return [{ address: "127.0.0.1", family: 4 as const }];
    };
    const named = { url: `http://files.test:${port}/files/data.bin`, fetch: { ...allow, resolve } };
    behaviour.cutAfter = 1024 * 1024;
    behaviour.cuts = 1;
    const r = run(named);
    await waitFor(() => seen.length >= 1);
    offline = true;
    // Back online after two failed lookups.
    const back = setInterval(() => {
      if (lookups >= 3) offline = false;
    }, 1);
    const { filePath } = await r.promise.finally(() => clearInterval(back));
    expect(lookups).toBeGreaterThanOrEqual(3);
    expect(sha(fs.readFileSync(filePath))).toBe(sha(behaviour.body));
  });

  it("fails with DiskSpaceError when the disk fills during a transfer of unknown size", async () => {
    behaviour.gzip = true;
    behaviour.contentType = "application/octet-stream";
    let looks = 0;
    const error = await run({
      timing: { ...fast, diskCheckBytes: 256 * 1024 },
      freeBytes: async () => (++looks > 2 ? 1024 : 10 * 1024 ** 3),
    }).promise.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DiskSpaceError);
    expect((error as Error).message).toBe("Not enough free space left on the disk for this file.");
    expect(files()).toEqual([]);
  });

  it("throws a web page answer as WebPageAnswerError", async () => {
    behaviour.contentType = "text/html";
    await expect(run().promise).rejects.toBeInstanceOf(WebPageAnswerError);
  });
});

describe("parseContentRange", () => {
  it("reads a range, with or without a total", () => {
    expect(parseContentRange("bytes 10-19/100")).toEqual({ start: 10, end: 19, total: 100 });
    expect(parseContentRange("bytes 10-19/*")).toEqual({ start: 10, end: 19, total: undefined });
    expect(parseContentRange("bytes */100")).toBeUndefined();
    expect(parseContentRange("bytes 19-10/100")).toBeUndefined();
  });
});

describe("the downloaded-from-the-internet mark", () => {
  it("writes what a browser writes", () => {
    expect(quarantineValue(0x6b285954 * 1000, "ab-cd")).toBe("0081;6b285954;The Downloader;AB-CD");
    expect(zoneIdentifier("https://e.com/a.zip")).toBe("[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=https://e.com/a.zip\r\n");
    expect(zoneIdentifier("https://e.com/a b\r\n")).toBe("[ZoneTransfer]\r\nZoneId=3\r\n");
  });
});

async function waitFor(check: () => boolean, ms = 10_000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("timed out");
    await sleep(5);
  }
}
