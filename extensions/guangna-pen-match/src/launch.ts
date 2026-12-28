/**
 * Raycast rejects `launchCommand` when the launched command takes more than 5 seconds to respond. Color Picker
 * only responds once a color is picked, so a timeout means the picker is open, not that the launch failed.
 */
export function isLaunchTimeout(error: unknown): boolean {
  return error instanceof Error && /timed out/i.test(error.message);
}
