import { needsReview } from "../azure/reviews.ts";
import { digest, type EventKind } from "../config.ts";
import { requestSignature } from "../pipeline-state.ts";
import type { Event, Snapshot } from "./types.ts";

export function eventsIn(snapshot: Snapshot): Event[] {
  return [
    ...snapshot.reviews.filter(needsReview).flatMap((pr) =>
      pr.assignments.map((a) => ({
        kind: a.kind,
        fingerprint: digest(JSON.stringify([a.kind, pr.key, a.key])),
      })),
    ),
    ...snapshot.rows.flatMap((row): Event[] =>
      row.event
        ? [
            {
              kind: row.event,
              detail: `${row.title.startsWith(row.pipeline) ? row.title : `${row.pipeline}: ${row.title}`} (${row.state})`,
              fingerprint: requestSignature(row),
              source: row.key.startsWith("approval:")
                ? "approvals"
                : /^(classic-|release:)/u.test(row.key)
                  ? "release"
                  : undefined,
              finishedAt: ["failed", "succeeded", "canceled"].includes(row.event) ? row.finishedAt : undefined,
            },
          ]
        : [],
    ),
  ];
}

export function transitions(
  before: Snapshot | undefined,
  after: Snapshot,
  remember: (fingerprint: string) => boolean,
  enabled: Record<EventKind, boolean>,
) {
  const prior = new Set(before ? eventsIn(before).map((event) => event.fingerprint) : []);
  return eventsIn(after).filter((event) => {
    const isNew = remember(event.fingerprint);
    if (!isNew || !before || prior.has(event.fingerprint) || !enabled[event.kind]) return false;
    if (event.source && before[event.source] !== "available") return false;
    if (event.finishedAt && Date.parse(event.finishedAt) < before.updated - 120_000) return false;
    return true;
  });
}
