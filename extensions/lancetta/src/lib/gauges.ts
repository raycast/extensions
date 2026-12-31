import {
  Advice,
  Agent,
  currentAdvice,
  formatSpan,
  isStale,
  LancettaUnavailable,
  refusalOf,
  shownPercent,
  Snapshot,
} from "./snapshot";
import { readAgo, resetTime, runOutAt, Tone, toneOf, whenLabel, WINDOWS } from "./windows";

/**
 * One gauge of the Agent Quota widget, as plain data so it can be checked without Raycast:
 * the widget turns `tone` into a colour with `BAND_COLOR`.
 */
export type QuotaGauge = {
  id: string;
  /** The agent, which the widget draws as the ring's icon: with an icon the title moves to the tooltip. */
  agent: string;
  title: string;
  /** `42% used` or `58% left`, as Lancetta is set to show it. */
  value: string;
  /** Matches `value`; absent when the percentage is unknown, never 0. */
  fraction?: number;
  /** The window and its reset, `5h · 18:30` or `7d · Fri`: beside a ring with an icon, where a third of a card has room for little more. */
  subtitle?: string;
  tone?: Tone;
  isStale: boolean;
  tooltip?: string;
};

/**
 * The card's gauges, most important first: each agent Lancetta watches, in its order, with its
 * 5-hour window then its week. A window the plan does not have (Claude's Ultra, no 5-hour one)
 * is left out.
 */
export function quotaGauges(snapshot: Snapshot, now: number, showLeft: boolean): QuotaGauge[] {
  const advice = currentAdvice(snapshot, now);
  return snapshot.agents.flatMap((agent) => agentGauges(agent, advice, now, showLeft));
}

function agentGauges(agent: Agent, advice: Advice[], now: number, showLeft: boolean): QuotaGauge[] {
  const reading = agent.reading;
  if (!reading) {
    // an empty ring says why, rather than the agent dropping off the card
    return [
      {
        id: agent.agent,
        agent: agent.agent,
        title: agent.agent,
        value: "no reading",
        // a state clears by itself or waits on a click; a fault is red, as the app draws it
        tone: agent.problem && !agent.problem.state ? "high" : undefined,
        isStale: false,
        tooltip: agent.problem?.title ?? "Waiting for Lancetta's first reading.",
      },
    ];
  }
  const stale = isStale(reading.observedAt, now);
  const notes = [
    reading.blocked ? `Refused by the account. ${refusalOf(reading)}.` : null,
    stale ? readAgo(reading, now) : null,
  ].filter(Boolean);
  return WINDOWS.filter(({ key }) => !reading[key].absent).map(({ key, label }) => {
    const { usedPercent: used, resetsAt } = reading[key];
    const runsOut = runOutAt(advice, agent.agent, key, reading[key], now);
    const tooltip = [
      resetsAt && resetsAt > now ? `Resets ${whenLabel(resetsAt, now)}.` : null,
      runsOut && resetsAt
        ? `At this pace runs out ${whenLabel(runsOut, now)}, ${formatSpan(resetsAt - runsOut)} before the reset.`
        : null,
      ...notes,
    ].filter(Boolean);
    return {
      id: `${agent.agent}.${key}`,
      agent: agent.agent,
      title: `${agent.agent} ${label}`,
      value: used === null ? "unknown" : shownPercent(used, showLeft),
      fraction: used === null ? undefined : Math.min(1, Math.max(0, (showLeft ? 100 - used : used) / 100)),
      // the icon names the agent, so the window goes beside the reading with its reset (Raycast's own AI Usage)
      subtitle: resetsAt ? `${label} · ${resetsAt <= now ? "reset due" : resetTime(resetsAt, now, key)}` : label,
      tone: toneOf(reading, used),
      isStale: stale,
      tooltip: tooltip.length ? tooltip.join(" ") : undefined,
    };
  });
}

/** What the card says when it has no gauges, and the action that helps first. */
export type QuotaEmpty = { title: string; subtitle: string; fix: "download" | "troubleshoot" | null };

/**
 * The empty state for a failed read (`LancettaUnavailable`), or for a snapshot with no agent in
 * it. `usage.json` itself can only be missing, unreadable or of another schema; `outdated` comes
 * from the app's exports and is mapped all the same.
 */
export function quotaEmptyState(error?: Error): QuotaEmpty {
  if (!error) {
    return { title: "No Agents Watched", subtitle: "Choose Claude or Codex in Lancetta's Settings.", fix: null };
  }
  switch (error instanceof LancettaUnavailable ? error.reason : "unreadable") {
    case "missing":
      return {
        title: "Lancetta Has Not Run on This Mac",
        subtitle: "Install the free menu bar app, or launch it once.",
        fix: "download",
      };
    case "outdated":
      return { title: "Update Lancetta", subtitle: "This extension needs Lancetta 0.70 or later.", fix: "download" };
    case "schema":
      return {
        title: "Update the Extension",
        subtitle: "This Lancetta writes a usage.json the extension cannot read yet.",
        fix: "troubleshoot",
      };
    default:
      return {
        title: "Could Not Read Lancetta's Usage",
        subtitle: "Show Quota says why; Troubleshooting helps.",
        fix: "troubleshoot",
      };
  }
}
