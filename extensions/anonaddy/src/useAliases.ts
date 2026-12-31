import { useCachedPromise } from "@raycast/utils";

import { alias } from "./api";
import { showAPIErrorToast } from "./error-handler";

function useAliases() {
  return useCachedPromise(() => alias.get(), [], {
    keepPreviousData: true,
    onError: (error) => void showAPIErrorToast(error),
  });
}

export default useAliases;
