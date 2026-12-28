import { trafficReport } from "../ai-traffic";
import { withExistingGraphOSSignIn } from "../platform-api";

type Input = {
  /** Exact graph ref, such as storefront@staging. */
  graphRef: string;
  /** Exact operation ID from an operation report. If provided, return client versions for that operation instead of top operations. */
  operationId?: string;
  /** 1 for the last complete hour (default), or 24 or 168 hours ending at least a day ago. */
  hours?: "1" | "24" | "168";
  /** Rank by requests, number of requests with errors, or p90 latency. Defaults to volume. */
  sort?: "volume" | "errors" | "latency";
  /** Compare current top operations with the preceding equal window. Omit for client reports. */
  comparePrevious?: boolean;
};

/** Read top operations by volume, errors or latency, or see which clients sent a specific operation. These are observed requests, not Saved operations. */
export default function tool({ graphRef, operationId, hours = "1", sort = "volume", comparePrevious }: Input) {
  return withExistingGraphOSSignIn(() =>
    trafficReport(
      graphRef,
      operationId ? { type: "Clients", operationId } : { type: "Operations" },
      hours,
      sort,
      comparePrevious,
    ),
  );
}
