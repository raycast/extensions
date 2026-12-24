import {
  active,
  creditFor,
  keys,
  mergedWeeks,
  names,
  providers,
  showCredit,
  visibleKeys,
  type Meter,
  type Credit,
  type Provider,
  type Options,
  type State,
} from "./model.mts";

export type Block =
  | { type: "head"; id: string; title: string; owner: Provider | "expiry" }
  | { type: "meter"; id: string; item: Meter; pair?: Meter }
  | { type: "checked"; id: string; owner: Provider; at: number; stale: boolean }
  | { type: "notice"; id: string; owner: Provider; text: string }
  | { type: "credit"; id: string; item: Credit };

// Raycast uses three rows per column. Keep each provider together. If Claude
// returns independent weekly resets, use three self-labelled rows instead.
export function layout(p: Options, data: State, now: number) {
  const groups: Block[][] = [];
  const credits: Credit[] = [];
  const hidden: Provider[] = [];
  for (const owner of providers) {
    if (p[owner] === false) continue;
    const source = data[owner];
    const credit = creditFor(owner, p, source, now);
    if (showCredit(credit, now)) credits.push(credit);
    const meters = active(p, data, owner, now);
    const selected = visibleKeys(p, owner);
    if (!selected.length) continue;
    if (!meters.length && !source?.snapshot) {
      hidden.push(owner);
      continue;
    }
    if (!meters.length && keys.some((k) => source?.snapshot?.readings[k] && !selected.includes(k))) continue;
    const rows: Block[] = [{ type: "head", id: owner, title: names[owner], owner }];
    const pair = mergedWeeks(meters);
    if (meters.length === 3 && !pair) rows.pop();
    for (const item of meters) {
      if (pair && item.key === "fable") continue;
      rows.push({
        type: "meter",
        id: item.key,
        item,
        pair: pair && item.key === "weekly" ? meters[2] : undefined,
      });
    }
    if (!meters.length) rows.push({ type: "notice", id: owner + "-empty", owner, text: "No active window" });
    if (rows.length < 3 && source?.snapshot)
      rows.push({
        type: "checked",
        id: owner + "-stamp",
        owner,
        at: source.snapshot.at,
        stale: !!source.issue,
      });
    groups.push(rows);
  }
  if (credits.length) {
    groups.push([
      { type: "head", id: "credits", title: "Full resets", owner: "expiry" },
      ...credits.map((item): Block => ({ type: "credit", id: item.provider + "-credit", item })),
    ]);
  }
  if (!groups.length && hidden.length)
    groups.push(
      hidden.map((owner) => ({
        type: "notice",
        owner,
        id: owner + "-unavailable",
        text: names[owner] + " unavailable",
      })),
    );
  return groups;
}
