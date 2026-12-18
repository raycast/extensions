// Keeps readings coming from one machine: renews streams before they end, opens a second connection when one stalls, and
// retries after a failure. It knows nothing about processes or ssh, so it can be tested with fake connections. Pure.
import { derive } from "../core/derive";
import type { Sample, Snapshot } from "../core/snapshot";

/** Why a connection ended, in words. */
export type Trouble = { title: string; advice: string; kind: string; retry: boolean };

export type Status =
  | { kind: "connecting" }
  | { kind: "live" }
  /** The last readings are old. A new connection is being tried. */
  | { kind: "stale"; since: number; problem?: Trouble }
  /** Waiting for the user to approve the connection in a browser. */
  | { kind: "approval"; url: string }
  /** Trying again cannot help until the user changes something. */
  | { kind: "failed"; problem: Trouble };

export type Connection = {
  stop: () => void;
  /** How many samples it delivers before it ends by itself. May only be known once it speaks. */
  ticks?: number;
};
/** Never called before `open` has returned. */
export type Handlers = {
  sample: (s: Sample) => void;
  /** The connection needs the user to open this link. */
  approval: (url: string) => void;
  end: (problem: Trouble) => void;
};

export type LiveOptions = {
  open: (on: Handlers) => Connection;
  /** Silence after which the readings count as old. */
  stallMs: number;
  /** How long a new connection may take to deliver its first sample. */
  startMs: number;
  onSnapshot: (s: Snapshot) => void;
  onStatus: (s: Status) => void;
};

const RETRY_MS = [1000, 2000, 5000, 10_000, 30_000];

export class Live {
  private current?: Connection;
  private next?: Connection;
  private previous?: Sample;
  private lastAt = 0;
  private failures = 0;
  private stopped = false;
  private waiting = false;
  private problem?: Trouble;
  /** The link a replacement connection asked for while the current one still delivers. */
  private asked?: string;
  private status: Status = { kind: "connecting" };
  private stall?: ReturnType<typeof setTimeout>;
  private retry?: ReturnType<typeof setTimeout>;

  constructor(private readonly o: LiveOptions) {}

  start(): void {
    this.stopped = false;
    this.o.onStatus(this.status);
    this.current = this.connect();
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.stall);
    clearTimeout(this.retry);
    this.current?.stop();
    this.next?.stop();
    this.current = this.next = undefined;
  }

  /** Starts over at once, for a Refresh or Try Again action. */
  restart(): void {
    this.stop();
    this.failures = 0;
    this.problem = undefined;
    this.waiting = false;
    this.asked = undefined;
    this.status = this.lastAt ? { kind: "stale", since: this.lastAt } : { kind: "connecting" };
    this.start();
  }

  private set(s: Status) {
    if (s.kind === this.status.kind && s.kind !== "stale") return;
    this.status = s;
    this.o.onStatus(s);
  }

  private connect(): Connection {
    let samples = 0;
    let ended = false;
    let approving = false;
    const self: Connection = {
      stop: () => {
        ended = true;
        clearTimeout(start);
        inner.stop();
      },
    };
    const start = setTimeout(() => {
      // Approval happens in a browser and takes as long as it takes.
      if (approving || ended) return;
      inner.stop();
      finish({ title: "No answer", advice: "The machine connected but sent nothing.", kind: "silent", retry: true });
    }, this.o.startMs);
    const finish = (problem: Trouble) => {
      if (ended) return;
      ended = true;
      clearTimeout(start);
      if (!this.stopped) this.ended(self, problem);
    };
    const inner = this.o.open({
      sample: (s) => {
        if (this.stopped || ended || (self !== this.current && self !== this.next)) return;
        clearTimeout(start);
        if (self === this.next) {
          const old = this.current;
          this.current = self;
          this.next = undefined;
          this.asked = undefined;
          old?.stop();
        }
        this.accept(s);
        // Whoever got this reading may have stopped us from inside accept: then no replacement either.
        if (this.stopped) return;
        // Start the replacement one tick early, so nothing is missed in between.
        if (inner.ticks && ++samples >= inner.ticks - 1 && !this.next) this.next = this.connect();
      },
      approval: (url) => {
        if (this.stopped || ended) return;
        approving = true;
        // Readings still arrive on the old connection. Ask only once they stop.
        if (self === this.next && this.current && this.status.kind === "live") this.asked = url;
        else this.askFor(url);
      },
      end: (problem) => finish(problem),
    });
    return self;
  }

  private askFor(url: string) {
    this.waiting = true;
    this.asked = undefined;
    clearTimeout(this.stall);
    this.set({ kind: "approval", url });
  }

  private accept(s: Sample) {
    const now = Date.now();
    const snapshot = derive(this.previous, s, now);
    this.previous = s;
    this.lastAt = now;
    this.failures = 0;
    this.waiting = false;
    this.problem = undefined;
    this.set({ kind: "live" });
    this.o.onSnapshot(snapshot);
    clearTimeout(this.stall);
    this.stall = setTimeout(() => this.stalled(), this.o.stallMs);
  }

  /** ssh can take 15 s to notice a frozen link. Open another beside it, and let the first one to speak win. */
  private stalled() {
    if (this.stopped || this.waiting) return;
    if (this.next && this.asked) return this.askFor(this.asked);
    this.set({ kind: "stale", since: this.lastAt, problem: this.problem });
    if (this.current && !this.next) this.next = this.connect();
  }

  private ended(which: Connection, problem: Trouble) {
    if (which === this.next) {
      this.next = undefined;
      this.asked = undefined;
      // The second connection failed while the first is still silent: try another in a while.
      if (this.current && this.status.kind === "stale") this.stall = setTimeout(() => this.stalled(), this.o.stallMs);
    } else if (which === this.current) this.current = undefined;
    else return;
    // The old stream often ends before its replacement speaks. Nothing is wrong while one of them is open.
    if (this.next && this.asked) return this.askFor(this.asked);
    if (this.current || this.next) return;
    clearTimeout(this.stall);
    this.waiting = false;
    this.problem = problem;
    if (!problem.retry) {
      this.set({ kind: "failed", problem });
      return;
    }
    // Also when nothing ever arrived (since 0): a first connection that keeps failing has to say why.
    this.set({ kind: "stale", since: this.lastAt, problem });
    const wait = RETRY_MS[Math.min(this.failures++, RETRY_MS.length - 1)];
    this.retry = setTimeout(() => {
      if (!this.stopped) this.current = this.connect();
    }, wait);
  }
}
