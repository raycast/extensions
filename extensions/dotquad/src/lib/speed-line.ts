import { randomFillSync } from "node:crypto";
import https from "node:https";
import { DotquadError } from "@dotquad/net";
import { mbps, measure, type Line, type Progress, type Span, type SpeedResult } from "./speed";

const SPEED_HOST = "https://speed.dotquad.app";
const PASS_URL = "https://api.dotquad.app/site/speed";
/** The upload server answers clients whose name starts with Dotquad. */
const HEADERS = { "user-agent": "DotquadRaycast/1.0 (speed test)" };
const CHUNK = 64 * 1024;

const fileName = (bytes: number) =>
  bytes === 0 ? "0" : bytes >= 1e6 ? `${bytes / 1e6}m` : `${bytes / 1000}k`;

/** Runs the test. Nothing about the result is sent anywhere. */
export async function runSpeedTest(
  signal?: AbortSignal,
  onProgress?: (p: Progress) => void,
): Promise<SpeedResult> {
  const pass = await getPass(signal);
  // A connection for each stream, so they fill the line, and one more for the round trips.
  const agent = new https.Agent({ keepAlive: true, maxSockets: 6 });
  const pingAgent = new https.Agent({ keepAlive: true, maxSockets: 1 });
  try {
    return await measure(serverLine(agent, pingAgent, pass, signal), (p) => {
      if (!signal?.aborted) onProgress?.(p);
    });
  } finally {
    agent.destroy();
    pingAgent.destroy();
  }
}

/**
 * A pass for this test's uploads. Only the daily limit stops a test: with any other answer it runs
 * without one, as on the website.
 */
async function getPass(signal?: AbortSignal): Promise<string | null> {
  let res: Response;
  try {
    res = await fetch(PASS_URL, { method: "POST", headers: HEADERS, signal });
  } catch {
    signal?.throwIfAborted();
    return null;
  }
  const body = (await res.json().catch(() => null)) as {
    pass?: string | null;
    error?: { limit?: number };
  } | null;
  if (res.status === 429 && body?.error?.limit)
    throw new DotquadError(429, {
      code: "rate_limited",
      message: `This address has run ${body.error.limit} speed tests today, here and on dotquad.app. Try again tomorrow.`,
    });
  return body?.pass ?? null;
}

function serverLine(
  agent: https.Agent,
  pingAgent: https.Agent,
  pass: string | null,
  signal?: AbortSignal,
): Line {
  // Random, so nothing on the way can make it smaller.
  const noise = randomFillSync(Buffer.allocUnsafe(1 << 20));

  const ping = () =>
    new Promise<number>((resolve, reject) => {
      const start = performance.now();
      const req = https
        .get(
          `${SPEED_HOST}/dl/0.bin`,
          { agent: pingAgent, headers: HEADERS, signal, timeout: 5000 },
          (res) => {
            const ms = performance.now() - start;
            res.on("error", reject);
            // Read to the end, so the connection is used again.
            res.resume().on("end", () => {
              if (res.statusCode === 200) resolve(ms);
              else reject(new Error(`The speed server answered ${res.statusCode}.`));
            });
          },
        )
        .on("timeout", () => req.destroy(new Error("The speed server took too long to answer.")))
        .on("error", reject);
    });

  const download = (bytes: number, clock: () => number, moved: (n: number) => void) =>
    new Promise<Awaited<ReturnType<Line["transfer"]>>>((resolve, reject) => {
      const begun = clock();
      const req = https
        .get(
          `${SPEED_HOST}/dl/${fileName(bytes)}.bin`,
          { agent, headers: HEADERS, signal, timeout: 15000 },
          (res) => {
            res.on("error", reject);
            if (res.statusCode !== 200) {
              res.resume();
              return reject(new Error(`The speed server answered ${res.statusCode}.`));
            }
            const spans: Span[] = [];
            let first = 0;
            let firstAt = 0;
            let total = 0;
            let open: Span | null = null;
            res.on("data", (chunk: Buffer) => {
              const at = clock();
              total += chunk.length;
              moved(chunk.length);
              // The first piece arrives with the time to the first byte, so it isn't timed.
              if (!open) {
                first = chunk.length;
                firstAt = at;
                open = { start: at, end: at, bytes: 0 };
                return;
              }
              open.bytes += chunk.length;
              open.end = at;
              // Pieces of 10 ms are fine enough for 250 ms slices.
              if (at - open.start >= 10) {
                spans.push(open);
                open = { start: at, end: at, bytes: 0 };
              }
            });
            res.on("end", () => {
              const end = clock();
              if (!total) return reject(new Error("The speed server sent no data."));
              if (open?.bytes) spans.push(open);
              const rate =
                total > first && end - firstAt >= 20
                  ? mbps(total - first, end - firstAt)
                  : mbps(total, end - begun);
              resolve({ bytes: total, ms: end - begun, mbps: rate, spans });
            });
          },
        )
        .on("timeout", () => req.destroy(new Error("The download stalled.")))
        .on("error", reject);
    });

  const upload = (bytes: number, idleMs: number, clock: () => number, moved: (n: number) => void) =>
    new Promise<Awaited<ReturnType<Line["transfer"]>>>((resolve, reject) => {
      const begun = clock();
      const req = https.request(
        `${SPEED_HOST}/up${pass ? `?pass=${encodeURIComponent(pass)}` : ""}`,
        {
          method: "POST",
          agent,
          signal,
          timeout: 15000,
          headers: {
            ...HEADERS,
            "content-type": "application/octet-stream",
            "content-length": bytes,
          },
        },
        (res) => {
          let text = "";
          res.setEncoding("utf8");
          res.on("error", reject);
          res.on("data", (s: string) => (text += s));
          res.on("end", () => {
            if (res.statusCode === 403)
              return reject(new Error("The speed server didn't accept uploads this time."));
            if (res.statusCode === 429)
              return reject(
                new Error("Too many uploads from this address. Try again in a minute."),
              );
            if (res.statusCode !== 200)
              return reject(new Error(`The speed server answered ${res.statusCode}.`));
            let serverMs = 0;
            try {
              serverMs = Number((JSON.parse(text) as { ms?: number }).ms) || 0;
            } catch {
              // Without the server's time, ours is used.
            }
            const end = clock();
            const wall = end - begun;
            // The server's own time, but never less than ours without the round trip, in case the
            // data was held on the way before the server saw it.
            const ms = Math.max(serverMs, wall - idleMs, 1);
            const start = Math.max(end - ms, begun);
            resolve({ bytes, ms: wall, mbps: mbps(bytes, ms), spans: [{ start, end, bytes }] });
          });
        },
      );
      req.on("timeout", () => req.destroy(new Error("The upload stalled."))).on("error", reject);
      let sent = 0;
      const write = () => {
        while (sent < bytes) {
          const at = sent % noise.length;
          const n = Math.min(CHUNK, bytes - sent, noise.length - at);
          sent += n;
          moved(n);
          if (!req.write(noise.subarray(at, at + n))) {
            req.once("drain", write);
            return;
          }
        }
        req.end();
      };
      write();
    });

  return {
    ping,
    transfer: (way, bytes, idleMs, clock, moved) =>
      way === "download" ? download(bytes, clock, moved) : upload(bytes, idleMs, clock, moved),
  };
}
