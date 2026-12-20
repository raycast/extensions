import { isMap, isScalar } from "yaml";
import { getProvidersPath } from "./providers";
import { loadConfig, writeConfig } from "./providers-io";

/** Rename provider display names by id. Only non-empty new names are applied. */
export async function renameProvidersInYaml(
  renames: Record<string, string>,
  filePath: string = getProvidersPath(),
): Promise<{ path: string; renamed: number }> {
  const { document, targetPath, raw, providers } = await loadConfig(filePath);

  let renamed = 0;
  for (const item of providers.items) {
    if (!isMap(item)) {
      continue;
    }
    const rawId = item.get("id");
    const rawIdValue =
      typeof rawId === "string" ? rawId : isScalar(rawId) && typeof rawId.value === "string" ? rawId.value : undefined;
    // Catalog trims provider ids; match that so a stored id like " cloud " still renames.
    const id = rawIdValue?.trim();
    if (!id || !(id in renames)) {
      continue;
    }
    const nextName = renames[id].trim();
    if (nextName) {
      item.set("name", nextName);
      renamed++;
    }
  }

  await writeConfig(document, targetPath, raw);
  return { path: targetPath, renamed };
}
