// A card with one figure and no chart, for panes that list things rather than measure them: open ports, services. Pure.
import { type Card, type Fact, card, headline } from "./card";
import type { ChartTheme, Level } from "./theme";

export type Summary = {
  value: string;
  unit: string;
  note: string;
  level: Level;
  /** Shown in the pill instead of the level's own word. */
  word?: string;
  facts: Fact[];
};

export function summaryCard(t: ChartTheme, s: Summary): Card {
  const alt = [`${s.value} ${s.unit}.`, `${s.note}.`, ...s.facts.map((f) => `${f.label} ${f.value}.`)].join(" ");
  return card(t, 104, headline(t, s), alt);
}
