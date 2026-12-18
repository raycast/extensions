export interface DeeplinkOptions {
  /** The URL scheme of the Raycast app. Beta builds may use their own. */
  scheme?: string;
  /** The extension's `owner`, or its `author` if it has no owner. */
  owner: string;
  extension: string;
  command: string;
  launchType?: "userInitiated" | "background";
  context?: Record<string, unknown>;
}

/** Format: https://developers.raycast.com/information/lifecycle/deeplinks */
export function createDeeplink(options: DeeplinkOptions): string {
  const { scheme = "raycast", owner, extension, command, launchType, context } = options;
  const query = [
    launchType && `launchType=${launchType}`,
    context && `context=${encodeURIComponent(JSON.stringify(context))}`,
  ].filter(Boolean);

  const url = `${scheme}://extensions/${owner}/${extension}/${command}`;
  return query.length > 0 ? `${url}?${query.join("&")}` : url;
}

/** What Fire Macro shows when it runs without a Quicklink, so there is no macro to fire. */
export const NO_MACRO_ID_MESSAGE = "Create a Quicklink from Search Macros to fire a macro";

/**
 * The macro id a Quicklink passes to Fire Macro, carried as `presetId` because macros are stored as
 * `Preset`s. Anything else (a direct launch, a blank or mistyped context) yields undefined.
 */
export function macroIdFromContext(context: { presetId?: unknown } | undefined): string | undefined {
  const id = context?.presetId;
  return typeof id === "string" && id.trim().length > 0 ? id : undefined;
}
