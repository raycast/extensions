import type { IngestOptions } from "../cli/arguments";
import type { Plan } from "../cli/documents";

export function planToIngestOptions(plan: Plan, eject: boolean): IngestOptions {
  return {
    destinations: plan.destinations.map(({ path }) => path),
    layout: plan.layout,
    ...(plan.name ? { name: plan.name } : {}),
    eject: eject && plan.source.is_volume,
  };
}
