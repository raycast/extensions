import { PARSE_CONCURRENCY } from "../helpers/constants";
import { getPackageJsonFiles, parsePackageJson } from "../helpers/extension-scan";
import { mapInBatches } from "../helpers/utils";

export default async function listInstalledExtensions() {
  const files = await getPackageJsonFiles();
  const extensions = await mapInBatches(files, PARSE_CONCURRENCY, parsePackageJson);

  return extensions.flatMap((extension) => {
    if (!extension || typeof extension.title !== "string" || !extension.title.trim()) return [];

    return [
      {
        title: extension.title,
        developer: extension.owner ?? extension.author,
        type: extension.isLocalExtension ? "local" : "store",
        commandCount: extension.commandCount,
        updatedAt: extension.updatedAt.toISOString(),
      },
    ];
  });
}
