import { applyActivityEvent } from "./rex";
import type { ActivityPatchContext, RexActivityEvent, RexActivityLoadResult } from "./rex";

export interface ActivityLiveReconcilerOptions {
  onChange: (result: RexActivityLoadResult | undefined) => void;
  onResync: () => void;
  maxPendingEvents?: number;
}

const DEFAULT_MAX_PENDING_EVENTS = 200;

interface JournalEntry {
  seq: number;
  event: RexActivityEvent;
}

/** Keeps streamed events authoritative across snapshot loads. */
export class ActivityLiveReconciler {
  private current: RexActivityLoadResult | undefined;
  private readonly journal: JournalEntry[] = [];
  private nextSeq = 0;
  // Sequence number at which the latest snapshot load started. Events before it
  // are already in that snapshot, so only later events are replayed onto it.
  private snapshotStartSeq: number | undefined;
  private overflowed = false;
  private readonly context: ActivityPatchContext = { revisions: new Map() };
  private readonly maxPendingEvents: number;

  constructor(private readonly options: ActivityLiveReconcilerOptions) {
    this.maxPendingEvents = options.maxPendingEvents ?? DEFAULT_MAX_PENDING_EVENTS;
  }

  /** Call when a snapshot load starts, before the Rex CLI is read. */
  beginSnapshot(): void {
    this.snapshotStartSeq = this.nextSeq;
    // Every later snapshot starts at or after this point, so older events are never replayed again.
    // An overflow before this point is covered by the new snapshot too.
    this.journal.splice(0, this.journal.length);
    this.overflowed = false;
  }

  onEvent(event: RexActivityEvent): void {
    const seq = this.nextSeq;
    this.nextSeq += 1;
    this.apply(event);

    // A snapshot that is still loading may have been read before this event,
    // so keep it until that snapshot can be reconciled against the event order.
    if (this.journal.length < this.maxPendingEvents) {
      this.journal.push({ seq, event });
    } else {
      this.overflowed = true;
    }
  }

  onSnapshot(data: RexActivityLoadResult | undefined): void {
    if (!data) {
      return;
    }

    const startSeq = this.snapshotStartSeq ?? 0;
    this.current = data;
    this.options.onChange(data);

    for (const { seq, event } of this.journal) {
      if (seq >= startSeq) {
        this.apply(event);
      }
    }

    if (this.overflowed) {
      this.overflowed = false;
      this.options.onResync();
    }
  }

  private apply(event: RexActivityEvent): void {
    if (!this.current) {
      return;
    }

    const { result, resync } = applyActivityEvent(this.current, event, this.context);

    if (result !== this.current) {
      this.current = result;
      this.options.onChange(result);
    }

    if (resync) {
      this.options.onResync();
    }
  }
}
