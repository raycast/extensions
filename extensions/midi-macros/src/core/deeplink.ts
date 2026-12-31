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
