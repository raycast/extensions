import type { Provider } from "./public-ip";

/** An absent or obsolete preference uses the same default everywhere. */
export function chooseProvider(preference: unknown): Provider {
  return preference === "ipip" || preference === "custom" ? preference : "ipify";
}
