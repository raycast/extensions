import { logger } from "@chrismessina/raycast-logger";
import { HeaterError } from "./errors";

export const toolLog = logger.child("[tool]");

/**
 * The only error detail that may reach a log line. A raw tuyapi error can carry the heater's IP address or key, so
 * logging one is never allowed: log this code, which is a fixed string, instead.
 */
export function errorCode(e: unknown): string {
  return e instanceof HeaterError ? e.code : "unexpected";
}
