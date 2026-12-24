import { trafficReport } from "../ai-traffic";
import { withExistingGraphOSSignIn } from "../platform-api";

type Input = {
  /** Exact graph ref, such as storefront@staging. */
  graphRef: string;
  /** 1 for the last complete hour (default), or 24 or 168 hours ending at least a day ago. */
  hours?: "1" | "24" | "168";
  /** Rank by fetch volume, number of fetches with errors, or p90 latency. Defaults to volume. */
  sort?: "volume" | "errors" | "latency";
  /** Compare current top subgraphs with the preceding equal window. */
  comparePrevious?: boolean;
};

/** Read subgraph fetch count, errors, and p90 latency for a federated graph variant. */
export default function tool({ graphRef, hours = "1", sort = "volume", comparePrevious }: Input) {
  return withExistingGraphOSSignIn(() => trafficReport(graphRef, { type: "Subgraphs" }, hours, sort, comparePrevious));
}
