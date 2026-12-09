import { List } from "@raycast/api";

export type NowPlayingState = "playing" | "paused";

// Equalizer bars from the assets folder, shown next to the song or episode that's playing: animated green while it
// plays, still gray while it's paused.
export function nowPlayingAccessory(state: NowPlayingState): List.Item.Accessory {
  return state === "paused"
    ? { icon: { source: "now-paused-flat.png" }, tooltip: "Paused" }
    : { icon: { source: "now-playing.gif" }, tooltip: "Now Playing" };
}
