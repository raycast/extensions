/** The human-readable message for any thrown value, used in HUDs and toasts. */
export function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
