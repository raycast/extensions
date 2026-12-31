import { usePromise } from "@raycast/utils";

import * as context from "./context";
import { showAPIErrorToast } from "./error-handler";

function useContext() {
  return usePromise(() => context.get(), [], { onError: (error) => void showAPIErrorToast(error) });
}

export default useContext;
