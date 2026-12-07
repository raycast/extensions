import type { AI } from "@raycast/api";
import { buildCatalogEntries, buildRegisteredModels } from "./lib/catalog.ts";
import { createOpenCodeClient } from "./lib/client.ts";
import { formatOpenCodeError } from "./lib/errors.ts";
import { streamOpenCodeCompletion } from "./lib/inference.ts";
import { createRaycastStorage, getSupportPath, MODEL_ICON, readPreferences } from "./lib/raycast-adapter.ts";
import { connectToOpenCodeService } from "./lib/service.ts";
import { loadCuration } from "./lib/storage.ts";

/**
 * Discovers enabled chat models configured in the user's OpenCode (>= 2.0) installation.
 */
export const getModels: AI.GetModels = async () => {
  const storage = createRaycastStorage();
  const prefs = readPreferences();

  try {
    const connection = await connectToOpenCodeService(prefs);
    const client = createOpenCodeClient(connection);
    const [modelsRes, providersRes, defaultRes, curation] = await Promise.all([
      client.model.list(),
      client.provider.list(),
      client.model.default().catch(() => undefined),
      loadCuration(storage),
    ]);

    const entries = buildCatalogEntries(modelsRes.data, providersRes.data, defaultRes?.data ?? undefined, curation);
    return buildRegisteredModels(entries, MODEL_ICON);
  } catch (err) {
    throw new Error(formatOpenCodeError(err));
  }
};

/**
 * Streams a Raycast AI completion (including tool calling and prompt caching) through OpenCode.
 */
export const streamCompletion: AI.StreamCompletion = (model, request) => {
  return streamOpenCodeCompletion(model, request, {
    preferences: readPreferences(),
    supportPath: getSupportPath(),
    storage: createRaycastStorage(),
  });
};
