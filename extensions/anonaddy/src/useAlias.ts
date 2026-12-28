import { useCachedPromise } from "@raycast/utils";

import { alias } from "./api";
import { showAPIErrorToast } from "./error-handler";

function useAlias(id: string) {
  return useCachedPromise(() => alias.get(id), [], {
    keepPreviousData: true,
    onError: (error) => void showAPIErrorToast(error),
  });
}

export default useAlias;
