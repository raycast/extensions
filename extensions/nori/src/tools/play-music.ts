import { request } from "../nori";
type Input = {
  /** Exact ID returned by Find Music or Read Player. */
  id: string;
  /** Copy the exact title of the item with this ID from Find Music or Read Player. */
  title: string;
  /** Use next for play next, enqueue to append, play to replace the current queue. */
  mode: "play" | "next" | "enqueue";
};
export const confirmation = ({ mode, title }: Input) => ({
  message: {
    play: `Replace the nori queue and play “${title}”?`,
    next: `Play “${title}” next?`,
    enqueue: `Add “${title}” to the end of the queue?`,
  }[mode],
});
export default async function playMusic({ id, mode }: Input) {
  return request("play", { id, mode });
}
