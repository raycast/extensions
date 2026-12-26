import { usePromise } from "@raycast/utils";
import { getTargetFolder } from "../lib/finder/target";

/** The folder new items go into. Errors are shown by the calling view, not as a toast. */
export function useTargetFolder(defaultFolder: string) {
  return usePromise(getTargetFolder, [defaultFolder], { onError: () => undefined });
}
