import { createSerialQueue } from "./latest";
import { SharingReply, TodayReply } from "./socket";
import { SummaryResult } from "./summary";

/**
 * The running PeakTock owns the sharing decision, in memory. It starts off on
 * every launch, turns on only after Connect, and turns off at Disconnect or
 * quit. The card saves nothing: it asks PeakTock and shows the answer.
 */
export type PeakTockClient = {
  /** Asks for today's stats. Never throws. An abort ends the request at once. */
  today: (signal: AbortSignal) => Promise<TodayReply>;
  /** Asks PeakTock to turn sharing on or off. Never throws. */
  sharing: (operation: "connect" | "disconnect") => Promise<SharingReply>;
};

export type CardState =
  /** PeakTock runs with sharing off. */
  | { status: "notConnected" }
  | { status: "connecting" }
  /** PeakTock did not confirm Connect. Polls go on and show what PeakTock says. */
  | { status: "connectFailed" }
  /** Any reply but "sharing is off": stats, or an empty state such as PeakTock not running. */
  | { status: "connected"; result: SummaryResult }
  /** Pending requests are stopped. Nothing is asked until PeakTock confirms. */
  | { status: "disconnecting" }
  /** PeakTock did not confirm Disconnect. This card stays stopped until a retry is confirmed. */
  | { status: "disconnectFailed" };

export type CardController = ReturnType<typeof createCardController>;

/**
 * Runs one card's requests and decides which answer may update it.
 *
 * - Only the newest request applies. Connect and Disconnect make every older
 *   request obsolete, so a late reply can never change the card.
 * - Disconnect aborts pending stats requests at once, shows an empty card and
 *   stops polling. Polling resumes only after PeakTock confirms sharing is off.
 * - Connect and Disconnect requests run one after another, so PeakTock gets
 *   them in the order the user chose them.
 */
export function createCardController(client: PeakTockClient, apply: (state: CardState) => void) {
  /** Increases with each request and action. Only the newest one may update the card. */
  let generation = 0;
  let connecting = false;
  let disconnecting = false;
  /** From Disconnect until PeakTock confirms it. */
  let stopped = false;
  let disposed = false;
  const pendingLoads = new Set<AbortController>();
  const actions = createSerialQueue();

  /** Starts a newer generation and ends every stats request in flight. */
  function invalidate(): number {
    for (const controller of pendingLoads) controller.abort();
    pendingLoads.clear();
    return ++generation;
  }

  const isCurrent = (id: number) => id === generation && !disposed;

  async function load(): Promise<void> {
    const id = ++generation;
    const controller = new AbortController();
    pendingLoads.add(controller);
    try {
      const reply = await client.today(controller.signal);
      if (!isCurrent(id) || controller.signal.aborted) return;
      apply(reply.kind === "notConnected" ? { status: "notConnected" } : { status: "connected", result: reply });
    } finally {
      pendingLoads.delete(controller);
    }
  }

  return {
    /** Asks for today's stats, unless Connect or Disconnect is running or the card is stopped. */
    refresh(): Promise<void> {
      if (disposed || stopped || connecting) return Promise.resolve();
      return load();
    },

    connect(): Promise<void> {
      if (disposed || stopped || connecting) return Promise.resolve();
      connecting = true;
      const id = invalidate();
      apply({ status: "connecting" });
      // Only the Connect request itself is queued, so a Disconnect pressed
      // meanwhile waits for PeakTock's answer to Connect, never for stats.
      const confirmed = actions.run(async () => {
        try {
          const reply = await client.sharing("connect");
          if (!isCurrent(id)) return false;
          if (reply === "confirmed") return true;
          if (reply === "notRunning") {
            apply({ status: "connected", result: { kind: "empty", reason: "notRunning" } });
          } else if (reply === "updateNeeded") {
            apply({ status: "connected", result: { kind: "empty", reason: "unknownSchema" } });
          } else {
            apply({ status: "connectFailed" });
          }
          return false;
        } finally {
          connecting = false;
        }
      });
      return confirmed.then((ok) => (ok && isCurrent(id) ? load() : undefined));
    },

    /** Also the retry after a failed Disconnect. */
    disconnect(): Promise<void> {
      if (disposed || disconnecting) return Promise.resolve();
      disconnecting = true;
      stopped = true;
      const id = invalidate();
      apply({ status: "disconnecting" });
      // Sent after a Connect still in flight, so PeakTock sees Disconnect last.
      return actions.run(async () => {
        try {
          const reply = await client.sharing("disconnect");
          if (!isCurrent(id)) return;
          if (reply === "confirmed") {
            stopped = false;
            apply({ status: "notConnected" });
          } else {
            apply({ status: "disconnectFailed" });
          }
        } finally {
          disconnecting = false;
        }
      });
    },

    /** The card is gone: no answer applies any more. A Disconnect in flight still reaches PeakTock. */
    dispose(): void {
      disposed = true;
      invalidate();
    },
  };
}

/**
 * Holds the card's controller and creates it the first time anything needs it,
 * also from an action. A Raycast run can deliver Enter before the widget's
 * effects have run; an action must then still reach PeakTock, never do nothing.
 */
export function createControllerSlot(make: () => CardController) {
  let current: CardController | undefined;
  return {
    get(): CardController {
      current ??= make();
      return current;
    },
    /** Ends the current controller. A later `get()` makes a new one. */
    dispose(): void {
      current?.dispose();
      current = undefined;
    },
  };
}
