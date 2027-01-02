import type { Config, Job, Source } from "../cli/documents";

export type QuickIngestDecision =
  { action: "start"; source: Source } | { action: "already-running"; job: Job } | { action: "choose" };

export function decideQuickIngest(sources: Source[], jobs: Job[], config: Config): QuickIngestDecision {
  const [card, ...otherCards] = sources.filter((source) => source.is_card);
  if (!card || otherCards.length > 0) return { action: "choose" };
  const job = jobs.find(({ source }) => source.path === card.path);
  if (job) return { action: "already-running", job };
  return config.destinations.length > 0 ? { action: "start", source: card } : { action: "choose" };
}
