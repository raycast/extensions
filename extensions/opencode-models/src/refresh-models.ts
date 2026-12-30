import { AI, Toast, showHUD, showToast } from "@raycast/api";
import { buildCatalogEntries, buildRegisteredModels } from "./lib/catalog.ts";
import { createOpenCodeClient } from "./lib/client.ts";
import { formatOpenCodeError } from "./lib/errors.ts";
import { createRaycastStorage, readPreferences } from "./lib/raycast-adapter.ts";
import { connectToOpenCodeService } from "./lib/service.ts";
import { loadCuration } from "./lib/storage.ts";

export default async function Command() {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Refreshing OpenCode models...",
  });

  try {
    const storage = createRaycastStorage();
    const prefs = readPreferences();
    const connection = await connectToOpenCodeService(prefs);
    const client = createOpenCodeClient(connection);

    const [modelsRes, providersRes, defaultRes, curation] = await Promise.all([
      client.model.list(),
      client.provider.list(),
      client.model.default().catch(() => undefined),
      loadCuration(storage),
    ]);

    const entries = buildCatalogEntries(modelsRes.data, providersRes.data, defaultRes?.data ?? undefined, curation);
    const enabledCount = buildRegisteredModels(entries).length;

    await AI.refreshModels();
    await toast.hide();
    await showHUD(
      `Refreshed ${enabledCount} OpenCode ${enabledCount === 1 ? "model" : "models"} (v${connection.info.version})`,
    );
  } catch (err) {
    toast.style = Toast.Style.Failure;
    toast.title = "Failed to refresh OpenCode models";
    toast.message = formatOpenCodeError(err);
  }
}
