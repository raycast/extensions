import { PROTOCOL_VERSION } from "./protocol.ts";
import type { HelloInfo, RequestType } from "./protocol.ts";

export type Compatibility = "ok" | "update_extension" | "update_app";

/**
 * Decides from a hello response whether the extension and the app can handle each other's requests.
 * A higher app protocol_version means the extension is outdated; a lower version or a missing
 * request type means the app is outdated.
 */
export function checkCompatibility(hello: HelloInfo, required: readonly RequestType[]): Compatibility {
  if (hello.protocolVersion > PROTOCOL_VERSION) return "update_extension";
  if (hello.protocolVersion < PROTOCOL_VERSION) return "update_app";
  return required.every((type) => hello.requests.includes(type)) ? "ok" : "update_app";
}
