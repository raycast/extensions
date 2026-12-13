import { lstatSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Socket } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { afterEach, describe, expect, it } from "vitest";
import { MAX_REPLY_LINE_BYTES, REQUEST_LINES, parseReply, requestSharing, requestToday } from "../src/socket";
import { FakePeakTock, leaveStaleSocket, makeSocketPath, startFakePeakTock } from "./fake-peaktock";

const FIXTURES = join(__dirname, "..", "fixtures");
/** Noon local time on the fixture date, so the system time zone cannot move the day. */
const FIXTURE_DAY = () => new Date(2026, 11, 10, 12);

function fixtureLine(name: string): string {
  return JSON.stringify(JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), "utf8")));
}

let cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.reverse()) await cleanup();
  cleanups = [];
});

function socketPath(): string {
  const { path, cleanup } = makeSocketPath();
  cleanups.push(cleanup);
  return path;
}

async function waitFor(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !condition(); i++) await delay(5);
  expect(condition()).toBe(true);
}

async function serve(path: string, respond: Parameters<typeof startFakePeakTock>[1]): Promise<FakePeakTock> {
  const fake = await startFakePeakTock(path, respond);
  cleanups.push(() => fake.close());
  return fake;
}

describe("requestToday", () => {
  it("sends one request line and reads the summary from the reply", async () => {
    const path = socketPath();
    const fake = await serve(path, (_request, socket) => socket.end(`${fixtureLine("normal")}\n`));

    const result = await requestToday(path, FIXTURE_DAY);

    expect(fake.requests).toEqual([REQUEST_LINES.today.trimEnd()]);
    expect(REQUEST_LINES).toEqual({
      today: '{"v":2,"op":"today"}\n',
      connect: '{"v":2,"op":"connect"}\n',
      disconnect: '{"v":2,"op":"disconnect"}\n',
    });
    expect(result.kind).toBe("ok");
    if (result.kind === "ok") expect(result.summary.wpm).toBe(84);
  });

  it("compares the reply date with the local date of the given time, not a fixed date", async () => {
    const path = socketPath();
    const reply = JSON.stringify({ ...JSON.parse(fixtureLine("normal")), date: "2031-05-06" });
    await serve(path, (_request, socket) => socket.end(`${reply}\n`));
    expect((await requestToday(path, () => new Date(2031, 4, 6, 12))).kind).toBe("ok");
    expect(await requestToday(path, () => new Date(2031, 4, 7, 12))).toEqual({ kind: "empty", reason: "notToday" });
    expect(await requestToday(path, () => new Date(2031, 4, 5, 12))).toEqual({ kind: "empty", reason: "notToday" });
  });

  it("reads a reply that arrives in pieces", async () => {
    const path = socketPath();
    await serve(path, (_request, socket) => {
      const line = `${fixtureLine("normal")}\n`;
      socket.write(line.slice(0, 10));
      setTimeout(() => socket.end(line.slice(10)), 20);
    });
    expect((await requestToday(path, FIXTURE_DAY)).kind).toBe("ok");
  });

  it("reports notRunning when there is no socket", async () => {
    expect(await requestToday(socketPath(), FIXTURE_DAY)).toEqual({ kind: "empty", reason: "notRunning" });
  });

  it("reports notRunning for a socket left by a crash", async () => {
    const path = socketPath();
    leaveStaleSocket(path);
    expect(lstatSync(path).isSocket()).toBe(true);
    expect(await requestToday(path, FIXTURE_DAY)).toEqual({ kind: "empty", reason: "notRunning" });
  });

  it("reports unavailable for something that is not a socket", async () => {
    const path = socketPath();
    writeFileSync(path, "not a socket");
    expect(await requestToday(path, FIXTURE_DAY)).toEqual({ kind: "empty", reason: "unavailable" });
  });

  it("gives up at the timeout when PeakTock does not answer", async () => {
    const path = socketPath();
    await serve(path, () => undefined);
    const started = Date.now();
    expect(await requestToday(path, FIXTURE_DAY, 150)).toEqual({ kind: "empty", reason: "unavailable" });
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it("reports malformed for a reply that is not a valid summary", async () => {
    const path = socketPath();
    await serve(path, (_request, socket) => socket.end("{not json\n"));
    expect(await requestToday(path, FIXTURE_DAY)).toEqual({ kind: "empty", reason: "malformed" });
  });

  it("reports unavailable when the connection closes before a full line", async () => {
    const path = socketPath();
    await serve(path, (_request, socket) => socket.end('{"schemaVersion":1'));
    expect(await requestToday(path, FIXTURE_DAY)).toEqual({ kind: "empty", reason: "unavailable" });
  });

  it("reports unavailable for an endless reply without a newline", async () => {
    const path = socketPath();
    await serve(path, (_request, socket) => socket.write("x".repeat(40_000)));
    expect(await requestToday(path, FIXTURE_DAY)).toEqual({ kind: "empty", reason: "unavailable" });
  });

  it("enforces the byte cap even when the newline arrives in the chunk that crosses it", async () => {
    const path = socketPath();
    // One write: a line longer than the cap, ending in a newline.
    await serve(path, (_request, socket) => socket.end(`${"x".repeat(MAX_REPLY_LINE_BYTES + 10)}\n`));
    expect(await requestToday(path, FIXTURE_DAY)).toEqual({ kind: "empty", reason: "unavailable" });
  });

  it("accepts a reply line just under the cap", async () => {
    const path = socketPath();
    const line = fixtureLine("normal");
    const padded = line.slice(0, -1) + " ".repeat(MAX_REPLY_LINE_BYTES - line.length - 1) + "}";
    expect(padded.length).toBe(MAX_REPLY_LINE_BYTES - 1);
    await serve(path, (_request, socket) => socket.end(`${padded}\n`));
    expect((await requestToday(path, FIXTURE_DAY)).kind).toBe("ok");
  });

  it.each([
    ["unsupportedVersion", "unknownSchema"],
    ["unknownOp", "unavailable"],
    ["unavailable", "unavailable"],
    ["busy", "unavailable"],
  ])("maps the error reply %s to %s", async (code, reason) => {
    const path = socketPath();
    await serve(path, (_request, socket) => socket.end(`{"error":"${code}","v":2}\n`));
    expect(await requestToday(path, FIXTURE_DAY)).toEqual({ kind: "empty", reason });
  });
});

describe("requestToday with an abort signal", () => {
  it("ends a pending request at once and never reads its late reply", async () => {
    const path = socketPath();
    const held: Socket[] = [];
    await serve(path, (_request, socket) => held.push(socket));
    const controller = new AbortController();
    const started = Date.now();
    const pending = requestToday(path, FIXTURE_DAY, 5_000, controller.signal);
    await waitFor(() => held.length === 1);
    controller.abort();
    expect(await pending).toEqual({ kind: "empty", reason: "unavailable" });
    expect(Date.now() - started).toBeLessThan(1_000);
    // The reply arrives after the abort, to a closed socket.
    held[0].end(`${fixtureLine("normal")}\n`);
  });

  it("sends nothing when the signal is already aborted", async () => {
    const path = socketPath();
    const fake = await serve(path, () => undefined);
    const controller = new AbortController();
    controller.abort();
    expect(await requestToday(path, FIXTURE_DAY, 2_000, controller.signal)).toEqual({
      kind: "empty",
      reason: "unavailable",
    });
    expect(fake.connectionCount()).toBe(0);
  });
});

describe("requestSharing", () => {
  it.each([
    ["connect", '{"sharing":"on","v":2}'],
    ["disconnect", '{"sharing":"off","v":2}'],
  ] as const)("sends %s and is confirmed only by exactly %s", async (operation, reply) => {
    const path = socketPath();
    const fake = await serve(path, (_request, socket) => socket.end(`${reply}\n`));
    expect(await requestSharing(operation, path)).toBe("confirmed");
    expect(fake.requests).toEqual([REQUEST_LINES[operation].trimEnd()]);
  });

  it.each([
    ["disconnect", '{"sharing":"on","v":2}'],
    ["connect", '{"sharing":"off","v":2}'],
    ["disconnect", '{"error":"busy","v":2}'],
    ["disconnect", '{"sharing":"off","v":1}'],
    ["disconnect", '{"sharing":"off","v":3}'],
    ["disconnect", "not json"],
  ] as const)("does not take %s answered with %s as confirmed", async (operation, reply) => {
    const path = socketPath();
    await serve(path, (_request, socket) => socket.end(`${reply}\n`));
    expect(await requestSharing(operation, path)).toBe("failed");
  });

  it("fails at the timeout when PeakTock does not answer", async () => {
    const path = socketPath();
    await serve(path, () => undefined);
    expect(await requestSharing("disconnect", path, 100)).toBe("failed");
  });

  it("reports notRunning when there is no socket", async () => {
    expect(await requestSharing("disconnect", socketPath())).toBe("notRunning");
  });

  it.each(['{"error":"unsupportedVersion","v":1}', '{"error":"unsupportedVersion","v":2}'])(
    "reports updateNeeded for %s",
    async (reply) => {
      const path = socketPath();
      await serve(path, (_request, socket) => socket.end(`${reply}\n`));
      expect(await requestSharing("connect", path)).toBe("updateNeeded");
    },
  );
});

describe("parseReply", () => {
  it("reads notConnected as sharing off, never as stats", () => {
    expect(parseReply('{"error":"notConnected","v":2}', "2026-12-10")).toEqual({ kind: "notConnected" });
    expect(parseReply('{"error":"notConnected","v":1}', "2026-12-10")).toEqual({
      kind: "empty",
      reason: "unavailable",
    });
  });

  it.each([
    '{"error":"unsupportedVersion"}',
    '{"error":"unsupportedVersion","v":3}',
    '{"error":"unsupportedVersion","v":"1"}',
  ])("shows unavailable, not Update needed, for the unversioned or misversioned error %s", (line) => {
    expect(parseReply(line, "2026-12-10")).toEqual({ kind: "empty", reason: "unavailable" });
  });

  it("never reads an error line as stats", () => {
    expect(parseReply('{"error":"unavailable","v":1,"wpm":99}', "2026-12-10")).toEqual({
      kind: "empty",
      reason: "unavailable",
    });
  });

  it("validates a summary with the schema-v1 parser", () => {
    expect(parseReply(fixtureLine("normal"), "2026-12-10").kind).toBe("ok");
    expect(parseReply(fixtureLine("earlier-day"), "2026-12-10")).toEqual({ kind: "empty", reason: "notToday" });
    expect(parseReply(fixtureLine("unknown-schema"), "2026-12-10")).toEqual({ kind: "empty", reason: "unknownSchema" });
    expect(parseReply(fixtureLine("malformed-fields"), "2026-12-10")).toEqual({ kind: "empty", reason: "malformed" });
  });
});
