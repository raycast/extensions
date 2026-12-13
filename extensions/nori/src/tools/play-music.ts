import { request } from "../nori";
type Input = {
  /** Exact ID returned by Find Music or Read Player. */
  id: string;
  /** Use next for play next, enqueue to append, play to replace the current queue. */
  mode: "play" | "next" | "enqueue";
};
export const confirmation = ({ mode }: Input) =>
  mode === "play"
    ? { message: "Replace the current nori queue and start playing?" }
    : undefined;
export default async function playMusic({ id, mode }: Input) {
  return request("play", { id, mode });
}
