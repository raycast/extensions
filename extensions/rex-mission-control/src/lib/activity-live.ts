import { applyActivityEvent } from "./rex";
import type { ActivityPatchContext, RexActivityEvent, RexActivityLoadResult } from "./rex";

export interface ActivityLiveReconcilerOptions {
  onChange: (result: RexActivityLoadResult | undefined) => void;
  onResync: () => void;
  maxPendingEvents?: number;
}

const DEFAULT_MAX_PENDING_EVENTS = 200;

/** Keeps streamed events authoritative across snapshot loads. */
export class ActivityLiveReconciler {
  private current: RexActivityLoadResult | undefined;
  private readonly journal: RexActivityEvent[] = [];
  private overflowed = false;
  private readonly context: ActivityPatchContext = { revisions: new Map() };
  private readonly maxPendingEvents: number;

  constructor(private readonly options: ActivityLiveReconcilerOptions) {
    this.maxPendingEvents = options.maxPendingEvents ?? DEFAULT_MAX_PENDING_EVENTS;
  }

  onEvent(event: RexActivityEvent): void {
    this.apply(event);

    // A later snapshot may have been read before this event, so keep it until
    // the next snapshot can be reconciled against the full event order.
    if (this.journal.length < this.maxPendingEvents) {
      this.journal.push(event);
    } else {
      this.overflowed = true;
    }
  }

  onSnapshot(data: RexActivityLoadResult | undefined): void {
    if (!data) {
      return;
    }

    this.current = data;
    const events = this.journal.splice(0, this.journal.length);
    this.options.onChange(data);

    for (const event of events) {
      this.apply(event);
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
