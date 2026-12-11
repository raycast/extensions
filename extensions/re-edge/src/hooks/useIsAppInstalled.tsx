import { ReactNode } from "react";
import { NotInstalledError } from "../components";
import { isAppInstalled } from "../utils/appUtils";

export function useIsAppInstalled(): { isInstalled: boolean; errorView?: ReactNode } {
  const installed = isAppInstalled();
  return {
    isInstalled: installed,
    errorView: installed ? undefined : <NotInstalledError />,
  };
}
