import { logger } from "@chrismessina/raycast-logger";
import TuyAPI from "tuyapi";
import type { RawDps } from "./dps";
import { isCompleteSnapshot } from "./dps";
import { HeaterError } from "./errors";
import type { DeviceIO } from "./heater";
import { errorCode } from "./log";

const log = logger.child("[transport]");

export interface DeviceConfig {
  id: string;
  key: string;
  ip: string;
  version: "3.3" | "3.4" | "3.5";
}

export const TIMEOUT_MS = 5000;

const NETWORK_CODES = new Set(["ECONNREFUSED", "EHOSTUNREACH", "ETIMEDOUT", "ENETUNREACH"]);

export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      log.warn("Operation hit its deadline", { ms });
      reject(new HeaterError("timeout"));
    }, ms);
    p.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export function mapTransportError(e: unknown): HeaterError {
  if (e instanceof HeaterError) return e;
  const code = typeof e === "object" && e !== null ? (e as { code?: unknown }).code : undefined;
  if (typeof code === "string" && NETWORK_CODES.has(code)) return new HeaterError("unreachable");
  const message = e instanceof Error ? e.message : "";
  if (/decrypt|hmac|key/i.test(message)) return new HeaterError("auth");
  return new HeaterError("unreachable");
}

interface Neuterable {
  connect(): Promise<unknown>;
  client?: { write(...args: never[]): unknown };
}

export interface DeviceLike extends Neuterable {
  get(o: { schema: true }): Promise<unknown>;
  set(o: unknown): Promise<unknown>;
  // tuyapi emits (payload, commandByte, sequenceN), always before it settles the get/set promise.
  on(event: "data" | "dp-refresh", cb: (payload: unknown, commandByte: number) => void): unknown;
}

/** tuyapi command bytes: a heater push or write echo, and the two query replies. */
const STATUS = 8;
const QUERY_REPLIES = new Set([10, 16]);

function dpsOf(payload: unknown): RawDps | undefined {
  if (typeof payload !== "object" || payload === null) return undefined;
  const dps = (payload as { dps?: unknown }).dps;
  return typeof dps === "object" && dps !== null ? (dps as RawDps) : undefined;
}

/**
 * Every event gets an ingestion index. A STATUS packet (cmd 8: a push or a write echo, routed as "dp-refresh" when it
 * lacks DP 1) always merges. A query reply (cmd 10/16) merges a key only if no STATUS for that key arrived after the
 * query was sent, so a reply the heater built earlier never overwrites newer state.
 *
 * On protocol 3.5, get() can answer once with stale values and then never again on that connection, while the heater
 * keeps pushing its state. So get() answers as soon as the query reply or the pushes complete a snapshot. query() is
 * the exception: it answers only from its own reply.
 *
 * `deadline` is the operation's absolute end (performance.now() based, a monotonic clock). A write waits for its echo until then, less any
 * reserve the caller asks for.
 */
export function makeAdapter(
  device: DeviceLike,
  isClosed: () => boolean,
  deadline: number = performance.now() + TIMEOUT_MS,
): DeviceIO {
  const latest: RawDps = {};
  const isComplete = () => isCompleteSnapshot(latest);
  let idx = 0;
  /** Index of the newest STATUS that carried each key. */
  const lastStatusIdx = new Map<string, number>();
  /**
   * The ingestion index when the one query in flight was sent. Only one device.get is ever unanswered at a time (see
   * sendQuery), so a reply always belongs to this mark.
   */
  let queryMark: number | undefined;
  /** Settles when the last reserved query slot frees: its reply arrived, or it gave up without sending. */
  let slotTail: Promise<void> = Promise.resolve();
  /**
   * Answers the query in flight from its cmd 10/16 reply event. On protocol 3.5, after a write, tuyapi emits that
   * reply but its get() promise never resolves (live trace, 2026-12-07), so the event is the reliable signal. With
   * one query in flight the event can only belong to it.
   */
  let answerPending: ((payload: unknown) => void) | undefined;
  const readers = new Set<() => void>();
  const collectors = new Set<(dps: RawDps) => void>();
  const remaining = () => Math.max(0, deadline - performance.now());

  const ingest = (payload: unknown, commandByte: number) => {
    const dps = dpsOf(payload);
    if (!dps) return;
    idx++;
    log.debug("Event received", { commandByte, dps });
    if (commandByte === STATUS) {
      for (const key of Object.keys(dps)) lastStatusIdx.set(key, idx);
      Object.assign(latest, dps);
      for (const collect of [...collectors]) collect(dps);
    } else if (QUERY_REPLIES.has(commandByte)) {
      // With no query outstanding, only keys no STATUS has ever carried are taken.
      const mark = queryMark ?? 0;
      queryMark = undefined;
      for (const [key, value] of Object.entries(dps)) {
        if ((lastStatusIdx.get(key) ?? 0) <= mark) latest[key] = value;
      }
      answerPending?.(payload);
    } else {
      return;
    }
    if (isComplete()) for (const wake of [...readers]) wake();
  };
  device.on("data", ingest);
  device.on("dp-refresh", ingest);

  /**
   * The connection-wide query gate: one device.get in flight, so each reply maps to its own mark. A caller reserves
   * the next slot synchronously, waits until the earlier query's reply has arrived, then rechecks closed and the
   * deadline, stamps its mark and sends. A query whose caller already completed from STATUS still holds the slot
   * until its reply arrives. A waiter that hits the deadline rejects timeout and, when its turn comes, frees the slot
   * without sending. tuyapi emits a reply as an event, which merges it, before the returned promise resolves.
   */
  const sendQuery = (): Promise<unknown> => {
    const previous = slotTail;
    let free!: () => void;
    slotTail = new Promise<void>((resolve) => (free = resolve));
    return new Promise<unknown>((resolve, reject) => {
      let gaveUp = false;
      const timer = setTimeout(() => {
        gaveUp = true;
        log.warn("Query gave up waiting for the query slot");
        reject(new HeaterError("timeout"));
      }, remaining());
      void previous.then(() => {
        clearTimeout(timer);
        if (gaveUp || isClosed() || remaining() <= 0) {
          log.debug("Query not sent", { gaveUp, closed: isClosed(), remainingMs: remaining() });
          free();
          if (!gaveUp) reject(new HeaterError("timeout"));
          return;
        }
        queryMark = idx;
        const sentAt = performance.now();
        log.debug("Query sent", { mark: idx });
        let answered = false;
        const settle = () => {
          answered = true;
          if (answerPending === answer) answerPending = undefined;
          queryMark = undefined;
          free();
        };
        // The reply event or tuyapi's promise, whichever comes first, answers the query exactly once.
        const answer = (payload: unknown) => {
          if (answered) return;
          settle();
          log.debug("Query answered", {
            elapsedMs: performance.now() - sentAt,
            dpKeys: Object.keys(dpsOf(payload) ?? {}),
          });
          resolve(payload);
        };
        answerPending = answer;
        device.get({ schema: true }).then(answer, (e: unknown) => {
          if (answered) return;
          settle();
          log.warn("Query failed", { elapsedMs: performance.now() - sentAt });
          reject(e);
        });
      });
    });
  };

  return {
    get() {
      if (isClosed()) return Promise.reject(new HeaterError("timeout"));
      return new Promise<RawDps>((resolve, reject) => {
        const finish = (settle: () => void) => {
          readers.delete(wake);
          clearTimeout(timer);
          settle();
        };
        const wake = () => finish(() => resolve({ ...latest }));
        // Partial pushes keep accumulating until the snapshot is complete, bounded by the deadline.
        const timer = setTimeout(() => {
          log.warn("get() timed out before a complete snapshot");
          finish(() => reject(new HeaterError("timeout")));
        }, remaining());
        readers.add(wake);
        sendQuery().then(
          () => {
            if (isComplete()) wake();
          },
          () => {
            // A failed get() is not fatal: the next event answers, and the deadline bounds the wait.
          },
        );
      });
    },

    query() {
      if (isClosed()) return Promise.reject(new HeaterError("timeout"));
      return new Promise<RawDps>((resolve, reject) => {
        let done = false;
        const finish = (settle: () => void) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          settle();
        };
        const timer = setTimeout(() => {
          log.warn("query() timed out");
          finish(() => reject(new HeaterError("timeout")));
        }, remaining());
        // Behind an earlier unanswered query this first drains that reply (merged under its own mark), then sends.
        sendQuery().then(
          () =>
            finish(() => {
              if (isComplete()) return resolve({ ...latest });
              log.warn("query() reply did not complete a snapshot");
              reject(new HeaterError("bad-response"));
            }),
          (e: unknown) =>
            finish(() =>
              reject(e instanceof HeaterError && e.code === "timeout" ? e : new HeaterError("not-confirmed")),
            ),
        );
      });
    },

    write(dps, options) {
      if (isClosed()) return Promise.reject(new HeaterError("timeout"));
      const keys = Object.keys(dps);
      const startedAt = performance.now();
      return new Promise<RawDps>((resolve, reject) => {
        /** The newest value each written key had in a STATUS since this write began. */
        const newest = new Map<string, unknown>();
        let done = false;
        const finish = (settle: () => void) => {
          if (done) return;
          done = true;
          collectors.delete(collect);
          clearTimeout(timer);
          settle();
        };
        const collect = (status: RawDps) => {
          for (const key of keys) if (key in status) newest.set(key, status[key]);
          if (keys.every((key) => newest.has(key) && newest.get(key) === dps[key])) {
            log.debug("Write confirmed", { elapsedMs: performance.now() - startedAt, matchedKeys: keys });
            finish(() => resolve({ ...latest }));
          }
        };
        const timer = setTimeout(
          () => {
            log.warn("Write not confirmed", {
              elapsedMs: performance.now() - startedAt,
              requestedKeys: keys,
              matchedKeys: keys.filter((key) => newest.has(key) && newest.get(key) === dps[key]),
            });
            finish(() => reject(new HeaterError("not-confirmed")));
          },
          Math.max(0, remaining() - (options?.reserveMs ?? 0)),
        );
        // Registered before set(), so an echo that beats the set() promise is still seen.
        collectors.add(collect);
        // The collector owns confirmation, so tuyapi isn't asked to wait: shouldWaitForResponse false skips its
        // _setResolver and lets its 5 s p-timeout clear at once instead of outliving the operation. Only a rejection
        // (e.g. an invalid argument) before the echo counts.
        let sent: Promise<unknown>;
        log.debug("Write sent", { dps });
        try {
          sent = device.set({ multiple: true, data: dps, shouldWaitForResponse: false });
        } catch (e) {
          sent = Promise.reject(e);
        }
        sent.catch((e: unknown) => {
          log.warn("Write rejected before an echo", { elapsedMs: performance.now() - startedAt, code: errorCode(e) });
          finish(() => reject(e));
        });
      });
    },

    async settle(ms) {
      if (isClosed()) throw new HeaterError("timeout");
      await new Promise((resolve) => setTimeout(resolve, ms));
      if (isClosed()) throw new HeaterError("timeout");
      return { ...latest };
    },

    neuter() {
      neuter(device);
    },
  };
}

/**
 * tuyapi's _send retries a write up to 5 times, each attempt calling this.connect() and then this.client.write(),
 * without knowing we have given up. After close, make both dead ends so a late retry can never reach the heater.
 *
 * Known exception to "nothing outlives the operation": tuyapi's private p-retry timers (1 + 2 + 4 + 8 + 16 s) can
 * still fire for up to about 31 s after the operation finishes. Once neutered they send nothing. The p-retry
 * AbortError path that could cancel them is not investigated yet.
 *
 * Accepted residual (Codex r7, R7-1): when a device answers a query with "data format error" or "json obj data
 * unvalid", tuyapi's get() falls back to set() with response waiting, which can leave one more p-timeout of at most
 * 5 s. It sends nothing after neuter. This heater has never sent either error.
 */
export function neuter(device: Neuterable): void {
  log.debug("Neuter applied");
  device.connect = () => Promise.reject(new HeaterError("timeout"));
  if (device.client) device.client.write = () => true;
}

/** `timeoutMs` can only shorten the operation's deadline, never extend it past TIMEOUT_MS. */
export async function withDevice<T>(
  config: DeviceConfig,
  fn: (io: DeviceIO) => Promise<T>,
  {
    timeoutMs = TIMEOUT_MS,
    connectTimeoutMs,
  }: {
    timeoutMs?: number;
    /** Bounds only the connect step; the operation after it keeps the rest of `timeoutMs` (Codex R19-1). */
    connectTimeoutMs?: number;
  } = {},
): Promise<T> {
  const budget = Math.min(TIMEOUT_MS, timeoutMs);
  const device = new TuyAPI({
    id: config.id,
    key: config.key,
    ip: config.ip,
    version: config.version,
    issueGetOnConnect: false,
  });
  // An unhandled "error" event would crash the process; failures surface via the promises instead.
  device.on("error", () => {});

  let closed = false;
  /** Set once connect() resolves. Until then nothing has been sent, so a failure is safe to retry elsewhere. */
  let connected = false;
  const io = makeAdapter(device, () => closed, performance.now() + budget);
  const connectStart = performance.now();
  log.debug("Connect start", { version: config.version });

  try {
    return await withTimeout(
      (async () => {
        await (connectTimeoutMs === undefined
          ? device.connect()
          : withTimeout(device.connect(), Math.min(connectTimeoutMs, budget)));
        connected = true;
        log.debug("Connected", { elapsedMs: performance.now() - connectStart });
        return fn(io);
      })(),
      budget,
    );
  } catch (e) {
    const mapped = mapTransportError(e);
    log.warn("Device operation failed", { code: mapped.code, connected, elapsedMs: performance.now() - connectStart });
    throw connected ? mapped : new HeaterError(mapped.code, { stage: "connect" });
  } finally {
    closed = true;
    try {
      device.disconnect();
      // disconnect() is a no-op until session negotiation finishes (e.g. wrong key), so destroy the socket too.
      (device as unknown as { client?: { destroy(): void } }).client?.destroy();
      neuter(device);
      log.debug("Disconnected", { elapsedMs: performance.now() - connectStart });
    } catch {
      // A failed disconnect must not mask the original result or error.
    }
  }
}
