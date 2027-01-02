// A preset's URL is a persistent match key, not a link to open.
// Use the original manager key on every Raycast channel.
export const PRESET_MATCH_URL = "raycast://extensions/jfox/toneclone/manage-presets";

// Raycast beta/dev builds register their own URL scheme (e.g. "raycast-beta").
// RAYCAST_SCHEME is set by the host; fall back to the stable scheme.
export function extensionDeeplink(command: string): string {
  return `${process.env.RAYCAST_SCHEME ?? "raycast"}://extensions/jfox/toneclone/${command}`;
}
