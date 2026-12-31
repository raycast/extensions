import { isAbortError } from "./errors";
import { ModelConfig, OdooRecord } from "./types";

export interface ModelSearchOutcome {
  config: ModelConfig;
  records: OdooRecord[];
  failed: boolean;
  error?: unknown;
}

export interface ModelSearchSummary {
  total: number;
  failed: number;
  firstError?: unknown;
}

export interface RunModelSearchesOptions {
  configs: ModelConfig[];
  search: (config: ModelConfig, signal?: AbortSignal) => Promise<OdooRecord[]>;
  onResult: (outcome: ModelSearchOutcome) => void;
  onSettled?: (summary: ModelSearchSummary) => void;
  signal?: AbortSignal;
}

export async function runModelSearches(options: RunModelSearchesOptions): Promise<void> {
  const { configs, search, onResult, onSettled, signal } = options;
  let settled = 0;
  let failed = 0;
  let firstError: unknown;

  await Promise.all(
    configs.map(async (config) => {
      try {
        const records = await search(config, signal);
        if (!signal?.aborted) {
          onResult({ config, records, failed: false });
        }
      } catch (error) {
        if (!signal?.aborted && !isAbortError(error)) {
          failed += 1;
          if (firstError === undefined) {
            firstError = error;
          }
          onResult({ config, records: [], failed: true, error });
        }
      } finally {
        settled += 1;
        if (settled === configs.length && !signal?.aborted) {
          onSettled?.({ total: configs.length, failed, firstError });
        }
      }
    }),
  );
}
