// The time a chart is drawn at. It can stand still for a moment and then catches up without a jump. Pure.

/** How fast it catches up: two thirds of the way in this time. */
const CATCH_UP_MS = 250;

export class GlideClock {
  private behind = 0;
  private real: number | undefined;

  now(real: number, held: boolean): number {
    const passed = Math.max(0, real - (this.real ?? real));
    this.real = real;
    if (held) this.behind += passed;
    else if (this.behind) {
      this.behind *= Math.exp(-passed / CATCH_UP_MS);
      if (this.behind < 5) this.behind = 0;
    }
    return real - this.behind;
  }
}
