import { compareFolders, countStatuses } from "../lib/sync/compare";
import { mb, toolFolder } from "../lib/tools/common";

type Input = {
  /** The source folder. */
  source: string;
  /** The folder to compare it with, such as a backup. */
  destination: string;
  /** Compare file contents instead of size and date (slower, finds silent changes). */
  byContents?: boolean;
};

/** Compares two folders: identical, new, changed, newer in the destination, only in the destination. Changes nothing. */
export default async function tool(input: Input) {
  const { entries } = await compareFolders(toolFolder(input.source), toolFolder(input.destination), {
    method: input.byContents ? "checksum" : "quick",
    ignore: [".git/", "node_modules/"],
  });
  return {
    counts: countStatuses(entries),
    differences: entries
      .filter((e) => e.status !== "identical")
      .slice(0, 60)
      .map((e) => ({ path: e.rel, status: e.status, MB: mb((e.source ?? e.dest)?.size ?? 0), reason: e.reason })),
  };
}
