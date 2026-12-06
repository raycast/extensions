/**
 * Who holds the live measurements paused (a speed test, a nearby scan, the radar). Each holder has its own name,
 * so one ending never resumes the measurements while another still needs them paused. A holder can wait for the
 * measurement cycle already under way, so its own work never overlaps the last pings.
 */
export class PauseGate {
  private owners = new Set<string>();
  private cycle: Promise<void> | null = null;

  constructor(private readonly onResume: () => void = () => undefined) {}

  /** True while at least one holder keeps the measurements paused. */
  get paused(): boolean {
    return this.owners.size > 0;
  }

  /**
   * `on`: pause for `owner`; resolves once the cycle under way (if any) has ended. Off: that holder's pause ends;
   * the measurements resume when no holder is left.
   */
  set(owner: string, on: boolean): Promise<void> {
    if (on) {
      this.owners.add(owner);
      return this.cycle ?? Promise.resolve();
    }
    const had = this.owners.delete(owner);
    if (had && this.owners.size === 0) this.onResume();
    return Promise.resolve();
  }

  /** Marks one measurement cycle as running; call the returned function when it has ended. */
  begin(): () => void {
    let end = () => undefined as void;
    const cycle = new Promise<void>((resolve) => (end = resolve));
    this.cycle = cycle;
    return () => {
      end();
      if (this.cycle === cycle) this.cycle = null;
    };
  }
}
