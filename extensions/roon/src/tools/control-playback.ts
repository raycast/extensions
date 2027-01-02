import { advised, inRoom } from "../ai";
import { control } from "../playback";

type Input = {
  /** "play" resumes what is paused. To start other music, use play-music. */
  command: "play" | "pause" | "next" | "previous";
  /** The exact name of a zone from get-zones. If the user named no room, leave it out and do not guess one. */
  zone?: string;
};

/** Resumes, pauses or skips in a zone. */
export default async function controlPlayback({ command, zone: name }: Input) {
  return advised(() => inRoom((roon, zone) => control(roon, zone, command), name, command === "play"));
}
