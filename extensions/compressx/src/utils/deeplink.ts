export type DeeplinkAction = "open" | "import";

export type DeeplinkParams = Record<string, string | undefined>;

/**
 * Builds a compresto:// URL. Paths are joined with "|" (the separator the app splits on)
 * and every value is percent-encoded, so names containing &, #, %, + or spaces reach the
 * app intact. Values are encoded with encodeURIComponent rather than URLSearchParams,
 * because the app decodes the query with URLComponents, which does not turn "+" into a space.
 */
export const buildDeeplink = (action: DeeplinkAction, paths: string[], params: DeeplinkParams = {}): string => {
  const query = [`path=${encodeURIComponent(paths.join("|"))}`];
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === "") return;
    query.push(`${key}=${encodeURIComponent(value)}`);
  });
  return `compresto://${action}?${query.join("&")}`;
};
