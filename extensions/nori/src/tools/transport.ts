import { request } from "../nori";
type Input = {
  /** Play resumes the existing queue. Use Play Music to start a new selection. */
  action: "play" | "pause" | "previous" | "next";
};
export const confirmation = ({ action }: Input) => ({
  message: {
    play: "Resume playback in nori?",
    pause: "Pause playback in nori?",
    previous: "Go back to the previous song in nori?",
    next: "Skip to the next song in nori?",
  }[action],
});
export default async function transport({ action }: Input) {
  return request("control", { action });
}
