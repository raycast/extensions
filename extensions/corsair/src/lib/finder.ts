import { statSync } from "node:fs";

import { getSelectedFinderItems } from "@raycast/api";

/** The files selected in Finder. Finder may not be frontmost; an empty list is the fallback, not an error. */
export async function finderSelection(): Promise<string[]> {
  try {
    return (await getSelectedFinderItems()).map((i) => i.path).filter((p) => statSync(p).isFile());
  } catch {
    return [];
  }
}
