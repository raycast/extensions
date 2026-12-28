import { useCachedPromise } from "@raycast/utils";

import { domains } from "./api";
import { showAPIErrorToast } from "./error-handler";

function useOptions() {
  return useCachedPromise(() => domains.options(), [], {
    keepPreviousData: true,
    onError: (error) => void showAPIErrorToast(error),
  });
}

export default useOptions;
