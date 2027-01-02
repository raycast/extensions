import { analyzeFolder } from "../lib/analyze/folder";
import { mb, toolFolder } from "../lib/tools/common";

type Input = {
  /** The folder to inspect, such as "~/Downloads". Defaults to the home folder. */
  folder: string;
};

/** Size, file counts, kinds of files, the biggest items and the oldest files in a folder. Changes nothing. */
export default async function tool(input: Input) {
  const a = await analyzeFolder(toolFolder(input.folder), { maxEntries: 200_000 });
  return {
    folder: a.root,
    totalMB: mb(a.bytes),
    files: a.files,
    folders: a.folders,
    truncated: a.stats.truncated,
    kinds: a.kinds.slice(0, 10).map((k) => ({ kind: k.key, files: k.files, MB: mb(k.bytes) })),
    biggestItems: a.children.slice(0, 10).map((c) => ({ path: c.path, MB: mb(c.bytes), isFolder: c.isDir })),
    largestFiles: a.largest.slice(0, 10).map((e) => ({ path: e.path, MB: mb(e.size) })),
    oldestFiles: a.oldest
      .slice(0, 5)
      .map((e) => ({ path: e.path, modified: new Date(e.mtimeMs).toISOString().slice(0, 10) })),
  };
}
