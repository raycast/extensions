import { useCallback } from "react";

import { getUser } from "../utils";
import { useBase } from "./base";

export function useUser() {
  return useBase({
    handler: useCallback(getUser, []),
    toasts: {
      loading: { title: "Loading..." },
      success: { title: "Done!!" },
      error: (err) => ({
        title: "Failed fetching data!",
        message: err.message,
      }),
    },
  });
}
