import { loadFeeds } from "../sofa/feeds";
import { buildDataset } from "../sofa/normalize";
import { platformName } from "../sofa/platforms";
import { Dataset } from "../sofa/types";

/** The dataset for a tool call: from the cache when it is fresh, like the commands. */
export async function loadDataset(): Promise<{ dataset: Dataset; warning?: string }> {
  const result = await loadFeeds();
  if (Object.keys(result.feeds).length === 0) {
    const reason = result.errors[0]?.message;
    throw new Error(`The SOFA feeds could not be downloaded${reason ? ` (${reason})` : ""}.`);
  }
  const failed = result.errors.map((error) => platformName(error.platform));
  return {
    dataset: buildDataset(result.feeds, result.summary),
    // An older copy from the cache is used for these; a platform without any copy is missing entirely.
    warning: failed.length > 0 ? `Could not refresh: ${failed.join(", ")}. Their data may be outdated.` : undefined,
  };
}

/** Runs a query on the dataset and returns its result, or `{ error }` so the model can tell the user why. */
export async function answer<T extends object>(query: (dataset: Dataset) => T) {
  try {
    const { dataset, warning } = await loadDataset();
    const result = query(dataset);
    return warning ? { ...result, warning } : result;
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}
