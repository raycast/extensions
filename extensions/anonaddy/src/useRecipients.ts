import { useCachedPromise } from "@raycast/utils";

import { recipients } from "./api";
import { showAPIErrorToast } from "./error-handler";

function useRecipients() {
  return useCachedPromise(() => recipients.getAll(), [], {
    keepPreviousData: true,
    onError: (error) => void showAPIErrorToast(error),
  });
}

export default useRecipients;
