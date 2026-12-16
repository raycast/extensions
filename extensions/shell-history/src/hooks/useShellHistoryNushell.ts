import { getShellHistoryNushellFromFiles } from "../utils/shell-utils";
import { useCachedPromise } from "@raycast/utils";

export const useShellHistoryNushell = () => {
  return useCachedPromise(() => {
    return getShellHistoryNushellFromFiles();
  }, []);
};
