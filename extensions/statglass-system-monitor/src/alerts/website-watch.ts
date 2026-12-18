// Tells the user when a watched website stops answering, comes back, or its certificate is about to expire. Pure.
import { type WebsiteCheck, certDays, isDown, websiteName } from "../core/websites";
import type { Alert } from "./watch";

export type WebsiteState = WebsiteCheck & {
  /** Checks in a row without an answer. */
  misses?: number;
  /** The last days-left mark told about, so each is told once. */
  certTold?: number;
};

/** A site has to miss this many checks in a row, a few minutes, before it counts as down. */
export const WEBSITE_MISSES = 3;
/** Days left at which an expiring certificate is told about. */
const CERT_MARKS = [14, 7, 3, 1];

export function watchWebsites(
  before: Record<string, WebsiteState>,
  checks: WebsiteCheck[],
  now: number,
): { state: Record<string, WebsiteState>; alerts: Alert[] } {
  const state: Record<string, WebsiteState> = {};
  const alerts: Alert[] = [];
  for (const c of checks) {
    const old = before[c.url];
    const name = websiteName(c.url);
    const misses = isDown(c) ? (old?.misses ?? 0) + 1 : 0;
    if (misses === WEBSITE_MISSES)
      alerts.push({
        topic: "website",
        level: "critical",
        title: `${name} is down`,
        detail: c.error ?? `It answers with error ${c.code}.`,
      });
    if (!misses && (old?.misses ?? 0) >= WEBSITE_MISSES)
      alerts.push({ topic: "website", level: "normal", title: `${name} is back`, detail: "It answers again." });
    const days = certDays(c, now);
    const mark = days === undefined ? undefined : CERT_MARKS.filter((m) => days <= m).pop();
    let certTold = old?.certTold;
    // A renewed certificate starts over.
    if (days !== undefined && days > CERT_MARKS[0]) certTold = undefined;
    if (mark !== undefined && (certTold === undefined || mark < certTold) && !c.certProblem) {
      certTold = mark;
      alerts.push({
        topic: "website",
        level: days! <= 3 ? "critical" : "high",
        title:
          days! <= 0
            ? `${name}'s certificate expires today`
            : days === 1
              ? `${name}'s certificate expires tomorrow`
              : `${name}'s certificate expires in ${days} days`,
        detail: "Renew it, or visitors will see a warning.",
      });
    }
    state[c.url] = { ...c, misses, ...(certTold !== undefined && { certTold }) };
  }
  return { state, alerts };
}
