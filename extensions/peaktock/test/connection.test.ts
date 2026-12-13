import { readFileSync } from "node:fs";
import { Socket } from "node:net";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { afterEach, describe, expect, it } from "vitest";
import { CardState, PeakTockClient, createCardController, createControllerSlot } from "../src/connection";
import { TodayReply, requestSharing, requestToday } from "../src/socket";
import {
  SharingPeakTock,
  SharingPeakTockOptions,
  makeSocketPath,
  startFakePeakTock,
  startSharingPeakTock,
} from "./fake-peaktock";

// Sample data only: the normal fixture, dated to match DAY.
const DAY = () => new Date(2026, 11, 10, 12);
const NORMAL = JSON.stringify(JSON.parse(readFileSync(join(__dirname, "..", "fixtures", "normal.json"), "utf8")));
const cleanups: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

function socketPath(): string {
  const { path, cleanup } = makeSocketPath();
  cleanups.push(cleanup);
  return path;
}

async function startPeakTock(path: string, options: Partial<SharingPeakTockOptions> = {}): Promise<SharingPeakTock> {
  const peakTock = await startSharingPeakTock(path, { stats: NORMAL, ...options });
  cleanups.push(() => peakTock.close());
  return peakTock;
}

/** One mounted card: its controller and every state it showed, in order. */
function mountCard(path: string, timeoutMs = 2_000) {
  const states: CardState[] = [];
  const client: PeakTockClient = {
    today: (signal) => requestToday(path, DAY, timeoutMs, signal),
    sharing: (operation) => requestSharing(operation, path, timeoutMs),
  };
  const controller = createCardController(client, (state) => states.push(state));
  cleanups.push(() => controller.dispose());
  return { controller, states, last: () => states.at(-1) };
}

const STATS = expect.objectContaining({ status: "connected", result: expect.objectContaining({ kind: "ok" }) });
const showsStats = (state: CardState) => state.status === "connected" && state.result.kind === "ok";

async function waitFor(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 400 && !condition(); i++) await delay(5);
  expect(condition()).toBe(true);
}

describe("sharing owned by the running PeakTock", () => {
  it("starts off: a new card shows Connect and gets no stats", async () => {
    const path = socketPath();
    const peakTock = await startPeakTock(path);
    const card = mountCard(path);

    await card.controller.refresh();
    expect(card.states).toEqual([{ status: "notConnected" }]);
    expect(peakTock.statsSent()).toBe(0);
  });

  it("Connect turns sharing on and shows stats, also on other cards", async () => {
    const path = socketPath();
    const peakTock = await startPeakTock(path);
    const card = mountCard(path);

    await card.controller.connect();
    expect(card.states).toEqual([{ status: "connecting" }, STATS]);
    expect(peakTock.isSharing()).toBe(true);
    expect(peakTock.requests).toEqual(['{"v":2,"op":"connect"}', '{"v":2,"op":"today"}']);

    const other = mountCard(path);
    await other.controller.refresh();
    expect(other.states).toEqual([STATS]);
  });

  it("Connect while PeakTock is not running shows that, not stats", async () => {
    const card = mountCard(socketPath());
    await card.controller.connect();
    expect(card.last()).toEqual({ status: "connected", result: { kind: "empty", reason: "notRunning" } });
  });

  it("Connect that PeakTock does not confirm offers a retry", async () => {
    const path = socketPath();
    const silent = await startFakePeakTock(path, () => undefined);
    cleanups.push(() => silent.close());
    const card = mountCard(path, 150);
    await card.controller.connect();
    expect(card.states).toEqual([{ status: "connecting" }, { status: "connectFailed" }]);
  });
});

describe("an older PeakTock build", () => {
  it("that sent version 1 stats without Connect gets version 2 requests and shows Update needed, never stats", async () => {
    const path = socketPath();
    // The previous draft server: answers v1 today unconditionally and rejects other versions.
    const old = await startFakePeakTock(path, (request, socket) => {
      const { v, op } = JSON.parse(request) as { v: number; op: string };
      socket.end(v === 1 && op === "today" ? `${NORMAL}\n` : '{"error":"unsupportedVersion","v":1}\n');
    });
    cleanups.push(() => old.close());
    const card = mountCard(path);

    await card.controller.refresh();
    await card.controller.connect();
    const updateNeeded = { status: "connected", result: { kind: "empty", reason: "unknownSchema" } };
    expect(card.states).toEqual([updateNeeded, { status: "connecting" }, updateNeeded]);
    expect(old.requests.every((line) => line.startsWith('{"v":2,'))).toBe(true);
  });
});

describe("Disconnect", () => {
  it("stops a slow pending reply at once, and the late reply never shows stats", async () => {
    const path = socketPath();
    const peakTock = await startPeakTock(path, { statsDelayMs: 300, lateStatsAfterDisconnect: true });
    const card = mountCard(path);
    await card.controller.connect();
    await waitFor(() => card.states.some(showsStats));
    card.states.length = 0;

    const slow = card.controller.refresh();
    await waitFor(() => peakTock.requests.length === 3);
    const disconnect = card.controller.disconnect();
    // Synchronous: the card is empty before PeakTock answers anything.
    expect(card.states).toEqual([{ status: "disconnecting" }]);
    await slow;
    await disconnect;
    expect(card.states).toEqual([{ status: "disconnecting" }, { status: "notConnected" }]);
    expect(peakTock.isSharing()).toBe(false);

    // Let the fake send its late stats line: it finds the request already closed.
    await delay(400);
    expect(card.states.some(showsStats)).toBe(false);
    expect(peakTock.statsSent()).toBe(1); // Only the reply before Disconnect.

    await card.controller.refresh();
    expect(card.last()).toEqual({ status: "notConnected" });
  });

  it("drops a late stats reply that the client read only after Disconnect was confirmed", async () => {
    const path = socketPath();
    // Holds each stats request until the test releases it, even after Disconnect.
    let sharing = false;
    const held: Socket[] = [];
    const fake = await startFakePeakTock(path, (request, socket) => {
      const { op } = JSON.parse(request) as { op: string };
      if (op === "connect") sharing = true;
      if (op === "disconnect") sharing = false;
      if (op === "connect") socket.end('{"sharing":"on","v":2}\n');
      else if (op === "disconnect") socket.end('{"sharing":"off","v":2}\n');
      else if (sharing) held.push(socket);
      else socket.end('{"error":"notConnected","v":2}\n');
    });
    cleanups.push(() => fake.close());
    const states: CardState[] = [];
    const replies: TodayReply[] = [];
    // A client that ignores the abort signal, so the late stats line is really read and decoded.
    const controller = createCardController(
      {
        today: async () => {
          const reply = await requestToday(path, DAY, 2_000);
          replies.push(reply);
          return reply;
        },
        sharing: (operation) => requestSharing(operation, path),
      },
      (state) => states.push(state),
    );
    cleanups.push(() => controller.dispose());
    const connecting = controller.connect(); // Its first stats request is held too.
    await waitFor(() => held.length === 1);
    const slow = controller.refresh();
    await waitFor(() => held.length === 2);
    states.length = 0;

    const started = Date.now();
    await controller.disconnect();
    // Disconnect does not wait for the held stats requests, including Connect's own.
    expect(Date.now() - started).toBeLessThan(500);
    expect(states).toEqual([{ status: "disconnecting" }, { status: "notConnected" }]);
    // Only now, after the confirmation, the sample stats are sent.
    for (const socket of held) socket.end(`${NORMAL}\n`);
    await Promise.all([connecting, slow]);

    expect(replies).toEqual([expect.objectContaining({ kind: "ok" }), expect.objectContaining({ kind: "ok" })]);
    expect(states).toEqual([{ status: "disconnecting" }, { status: "notConnected" }]);
  });

  it("keeps Disconnect working when PeakTock sends an unfamiliar stats format", async () => {
    const path = socketPath();
    const unknown = JSON.stringify(
      JSON.parse(readFileSync(join(__dirname, "..", "fixtures", "unknown-schema.json"), "utf8")),
    );
    const peakTock = await startPeakTock(path, { stats: unknown });
    const card = mountCard(path);
    await card.controller.connect();
    expect(card.last()).toEqual({ status: "connected", result: { kind: "empty", reason: "unknownSchema" } });
    expect(peakTock.isSharing()).toBe(true);

    await card.controller.disconnect();
    expect(card.last()).toEqual({ status: "notConnected" });
    expect(peakTock.isSharing()).toBe(false);
  });

  it("against an older PeakTock that rejects version 2, Disconnect stays unconfirmed and offers a retry", async () => {
    const path = socketPath();
    const old = await startFakePeakTock(path, (_request, socket) =>
      socket.end('{"error":"unsupportedVersion","v":1}\n'),
    );
    cleanups.push(() => old.close());
    const card = mountCard(path);
    await card.controller.disconnect();
    expect(card.last()).toEqual({ status: "disconnectFailed" });
  });

  it.each(["silent", "error"] as const)(
    "that PeakTock does not confirm (%s) keeps the card stopped and offers a retry",
    async (mode) => {
      const path = socketPath();
      const peakTock = await startPeakTock(path, { disconnect: mode });
      const card = mountCard(path, 150);
      await card.controller.connect();
      expect(card.last()).toEqual(STATS);

      await card.controller.disconnect();
      expect(card.states.slice(-2)).toEqual([{ status: "disconnecting" }, { status: "disconnectFailed" }]);
      expect(peakTock.isSharing()).toBe(true);

      // Stopped: polls and reloads ask nothing, so no stats can come back.
      const requests = peakTock.requests.length;
      await card.controller.refresh();
      await card.controller.connect();
      expect(peakTock.requests.length).toBe(requests);
      expect(card.last()).toEqual({ status: "disconnectFailed" });

      // The retry is confirmed once PeakTock answers again.
      peakTock.options.disconnect = "confirm";
      await card.controller.disconnect();
      expect(card.last()).toEqual({ status: "notConnected" });
      expect(peakTock.isSharing()).toBe(false);
      await card.controller.refresh();
      expect(card.last()).toEqual({ status: "notConnected" });
    },
  );

  it("is not confirmed while PeakTock is not running", async () => {
    const card = mountCard(socketPath());
    await card.controller.disconnect();
    expect(card.last()).toEqual({ status: "disconnectFailed" });
  });

  it("pressed while Connect is in flight reaches PeakTock after it", async () => {
    const path = socketPath();
    const peakTock = await startPeakTock(path);
    const card = mountCard(path);
    const connect = card.controller.connect();
    const disconnect = card.controller.disconnect();
    await Promise.all([connect, disconnect]);
    expect(peakTock.requests).toEqual(['{"v":2,"op":"connect"}', '{"v":2,"op":"disconnect"}']);
    expect(peakTock.isSharing()).toBe(false);
    expect(card.last()).toEqual({ status: "notConnected" });
    expect(card.states.some(showsStats)).toBe(false);
  });

  it("still reaches PeakTock when the card closes while it runs", async () => {
    const path = socketPath();
    const peakTock = await startPeakTock(path);
    const card = mountCard(path);
    await card.controller.connect();
    const disconnect = card.controller.disconnect();
    card.controller.dispose();
    await disconnect;
    expect(peakTock.isSharing()).toBe(false);
  });
});

describe("quitting and restarting PeakTock", () => {
  it("quit shows PeakTock isn't running; the restarted PeakTock starts with sharing off", async () => {
    const path = socketPath();
    const first = await startPeakTock(path);
    const card = mountCard(path);
    await card.controller.connect();
    expect(card.last()).toEqual(STATS);

    await first.close();
    await card.controller.refresh();
    expect(card.last()).toEqual({ status: "connected", result: { kind: "empty", reason: "notRunning" } });

    const restarted = await startPeakTock(path);
    await card.controller.refresh();
    expect(card.last()).toEqual({ status: "notConnected" });
    expect(restarted.statsSent()).toBe(0);

    await card.controller.connect();
    expect(card.last()).toEqual(STATS);
  });
});

describe("the card's controller slot", () => {
  it("lets Connect reach PeakTock before anything else created the controller", async () => {
    const path = socketPath();
    const peakTock = await startPeakTock(path);
    const states: CardState[] = [];
    const slot = createControllerSlot(() =>
      createCardController(
        { today: (signal) => requestToday(path, DAY, 2_000, signal), sharing: (op) => requestSharing(op, path) },
        (state) => states.push(state),
      ),
    );
    cleanups.push(() => slot.dispose());

    // Enter arrives first: no refresh and no effect has run yet.
    await slot.get().connect();
    expect(peakTock.isSharing()).toBe(true);
    expect(states.at(-1)).toEqual(STATS);
  });

  it("returns the same controller until disposed, then a fresh one", () => {
    let made = 0;
    const slot = createControllerSlot(() => {
      made++;
      return createCardController(
        { today: async () => ({ kind: "notConnected" }), sharing: async () => "failed" },
        () => undefined,
      );
    });
    const first = slot.get();
    expect(slot.get()).toBe(first);
    slot.dispose();
    expect(slot.get()).not.toBe(first);
    expect(made).toBe(2);
    slot.dispose();
  });
});
