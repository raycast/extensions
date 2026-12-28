import { logger, type Logger } from "@chrismessina/raycast-logger";

export { logger };

/** A logger whose lines start with `[prefix]`, so catalog, preview, and install output can be told apart. */
export function getLogger(prefix: string): Logger {
  return logger.child(`[${prefix}]`);
}
