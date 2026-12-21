// The top of a chart whose values have no fixed maximum, such as network speed. Pure.

/** The next 1, 2 or 5 above the peak, so labels stay round. */
export function roundTop(peak: number, least: number): number {
  const v = Math.max(peak, least);
  const unit = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 5, 10].map((n) => n * unit).find((n) => n >= v * 0.999) ?? v;
}

const EASE_MS = 500;

/** Glides to a new top instead of jumping, and only shrinks when the chart has been well below it. */
export class Scale {
  top: number;
  private from: number;
  private since = 0;
  constructor(private readonly least: number) {
    this.top = this.from = least;
  }
  update(peak: number, now: number): void {
    const next = roundTop(peak, this.least);
    if (next === this.top || (next < this.top && peak > this.top * 0.4)) return;
    this.from = this.at(now);
    this.top = next;
    this.since = now;
  }
  settled(now: number): boolean {
    return now - this.since >= EASE_MS;
  }
  at(now: number): number {
    const p = Math.max(0, Math.min(1, (now - this.since) / EASE_MS));
    return this.from + (this.top - this.from) * (1 - (1 - p) ** 3);
  }
}
