// Keeps a live list still while the user is moving through it. Pure.

export const HOLD_MS = 3000;
/** A selection change this soon after new rows may come from the rows moving, not from the user. */
const SETTLE_MS = 300;

export class Hold {
  private until = 0;
  private landedAt = -Infinity;
  private index: number | undefined;

  /** New rows are on screen. */
  landed(now: number): void {
    this.landedAt = now;
  }

  /** Returns true when the user moved, which holds the list for a while. */
  selected(index: number, now: number): boolean {
    const before = this.index;
    this.index = index;
    // The first selection is the launcher's own. So is one that stays in place while other rows arrive under it.
    if (before === undefined || (before === index && now - this.landedAt < SETTLE_MS)) return false;
    this.until = now + HOLD_MS;
    return true;
  }

  /** The user scrolls, which holds the list until a while after they stop. */
  scrolled(scrolling: boolean, now: number): void {
    this.until = scrolling ? Infinity : now + HOLD_MS;
  }

  active(now: number): boolean {
    return now < this.until;
  }

  release(): void {
    this.until = 0;
  }
}
