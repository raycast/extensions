import { usePromise } from "@raycast/utils";
import { List } from "@raycast/api";
import { lstat } from "node:fs/promises";
import { useMemo } from "react";
import { CompareSyncHome } from "./components/sync/CompareSyncViews";
import { getSelection } from "./lib/finder/selection";
import { getPrefs } from "./lib/prefs";

/** Two selected folders become source and destination; one becomes the source. */
async function selectedFolders(): Promise<string[]> {
  const paths = await getSelection().catch(() => [] as string[]);
  const folders: string[] = [];
  for (const p of paths.slice(0, 2)) if ((await lstat(p).catch(() => undefined))?.isDirectory()) folders.push(p);
  return folders;
}

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  const { data, isLoading } = usePromise(selectedFolders, [], { onError: () => undefined });
  if (isLoading) return <List isLoading />;
  return <CompareSyncHome prefs={prefs} source={data?.[0]} dest={data?.[1]} />;
}
