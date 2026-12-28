import { useCachedPromise } from "@raycast/utils";
import net from "net";
import { getPrivacyLists } from "../utils/whatismyiper";

export function usePrivacyLists(ip: string | undefined) {
  const target = ip ? ip.trim() : "";
  return useCachedPromise((ip: string) => getPrivacyLists(ip), [target], {
    execute: net.isIP(target) !== 0,
    keepPreviousData: false,
    failureToastOptions: { title: "Privacy Lists check failed" },
  });
}
