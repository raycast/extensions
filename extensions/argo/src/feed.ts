import { HubError, type Hub, type Connection } from "./core.js";
import type { ClientSnapshot as Snapshot } from "./core.js";
import type { BridgeEvent, Session } from "./protocol.js";

type FeedState = {
  loading: boolean;
  connection: Connection;
  snapshot?: Snapshot;
  sessions?: Session[];
  error?: unknown;
};
type Listener = (state: FeedState) => void;
type Resource = {
  binding?: string;
  listeners: Set<Listener>;
  snapshot?: Snapshot;
  sessions?: Session[];
  error?: unknown;
  applied: number;
  received: number;
  pending?: Promise<void>;
  timer?: ReturnType<typeof setTimeout>;
  retry?: ReturnType<typeof setTimeout>;
  lastRead: number;
};
const feeds = new Map<string, BridgeStream>();

// Consumers share the verified endpoint, never credentials or cached data across
// identities. Each resource acknowledges invalidations only once its read succeeds.
class BridgeStream {
  readonly resources = new Map<string, Resource>();
  readonly controller = new AbortController();
  private watchFloor?: number;
  private connection: Connection = "connecting";
  constructor(readonly client: Hub) {}

  notify(r: Resource) {
    const state: FeedState = {
      loading: r.applied < 0 && !r.error,
      connection: r.error ? "offline" : this.connection,
      sessions: r.sessions,
      snapshot: r.snapshot,
      error: r.error,
    };
    for (const listener of r.listeners) listener(state);
  }
  private status = (value: Connection) => {
    this.connection = value;
    for (const r of this.resources.values()) {
      if (value === "offline") {
        clearTimeout(r.timer);
        clearTimeout(r.retry);
      }
      this.notify(r);
    }
  };
  private change = (event: BridgeEvent) => {
    for (const r of this.resources.values()) {
      if (r.binding && event?.bindingId !== r.binding) continue;
      if (event && event.cursor <= r.applied) continue;
      r.received = Math.max(r.received, event?.cursor ?? r.applied + 1);
      const urgent = r.binding && event.type !== "message";
      if (r.pending || (r.timer && !urgent)) continue;
      const delay = urgent ? 0 : Math.max(0, r.lastRead + (r.binding ? 65 : 200) - performance.now());
      clearTimeout(r.timer);
      r.timer = setTimeout(() => {
        r.timer = undefined;
        void this.read(r);
      }, delay);
    }
  };
  private reset = async () => {
    const active = [...this.resources.values()];
    await Promise.all(
      active.map(async (r) => {
        await r.pending;
        if (r.listeners.size) await this.read(r, true);
      }),
    );
    const cursors = active.filter((r) => r.listeners.size && !r.error).map((r) => r.applied);
    if (!cursors.length) throw new Error("No fresh bridge snapshot");
    return (this.watchFloor = Math.min(...cursors));
  };
  private needsCatchUp(r: Resource, cursor: number) {
    if (this.watchFloor === undefined || cursor >= this.watchFloor) return false;
    // A pending read can finish behind the cursor another resource used to start the watch.
    // Nothing before that cursor will be replayed, so read this resource again.
    r.received = Math.max(r.received, this.watchFloor);
    r.error = undefined;
    return true;
  }
  read(r: Resource, reset = false): Promise<void> {
    if (r.pending) return r.pending;
    clearTimeout(r.timer);
    clearTimeout(r.retry);
    r.timer = r.retry = undefined;
    r.lastRead = performance.now();
    r.pending = (async () => {
      try {
        if (reset) r.received = -1;
        if (r.binding) {
          const result = await this.client.snapshot(r.binding, undefined, reset ? null : (r.snapshot ?? null));
          if (!r.listeners.size) return;
          if (!reset && this.needsCatchUp(r, result.cursor)) return;
          r.snapshot = result;
          r.applied = result.cursor;
        } else {
          const result = await this.client.sessions();
          if (!r.listeners.size) return;
          if (!reset && this.needsCatchUp(r, result.cursor)) return;
          r.sessions = result.sessions;
          r.applied = result.cursor;
        }
        r.error = undefined;
        this.notify(r);
        if (this.watchFloor === undefined && r.listeners.size) {
          this.watchFloor = r.applied;
          void this.client
            .watch(r.applied, this.controller.signal, this.change, this.reset, this.status)
            .catch(() => this.status("offline"));
        }
      } catch (cause) {
        if (!r.listeners.size) return;
        r.error = cause;
        this.notify(r);
        if (!(cause instanceof HubError && [401, 403, 404, 409].includes(cause.status))) {
          r.retry = setTimeout(() => {
            void this.read(r);
          }, 1000);
        }
      } finally {
        r.pending = undefined;
        if (r.listeners.size && !r.error && r.received > r.applied)
          r.timer = setTimeout(
            () => {
              void this.read(r);
            },
            r.binding ? 50 : 200,
          );
      }
    })();
    return r.pending;
  }
}

export function subscribeHub(
  identity: string,
  address: string,
  create: () => Hub,
  binding: string | undefined,
  listener: Listener,
) {
  const key = JSON.stringify([identity, address]);
  const stream = feeds.get(key) ?? new BridgeStream(create());
  feeds.set(key, stream);
  const id = binding ?? "";
  const r: Resource = stream.resources.get(id) ?? {
    binding,
    listeners: new Set(),
    applied: -1,
    received: -1,
    lastRead: 0,
  };
  stream.resources.set(id, r);
  r.listeners.add(listener);
  stream.notify(r);
  const ready = r.pending ?? (r.applied < 0 ? stream.read(r) : Promise.resolve());
  return {
    client: stream.client,
    ready,
    refresh: async (through?: number) => {
      if (!r.listeners.has(listener)) return;
      // A read that began before a POST may not include its effect.
      if (r.pending) await r.pending;
      if (typeof through === "number" && r.applied >= through && !r.error) return;
      if (r.listeners.has(listener)) await stream.read(r);
    },
    release: () => {
      if (!r.listeners.delete(listener) || r.listeners.size) return;
      clearTimeout(r.timer);
      clearTimeout(r.retry);
      stream.resources.delete(id);
      if (!stream.resources.size) {
        feeds.delete(key);
        stream.controller.abort();
        stream.client.close();
      }
    },
  };
}
