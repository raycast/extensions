import { request } from "../nori";
type Input = { action: "play" | "pause" | "previous" | "next" };
export default async function transport({ action }: Input) {
  return request("control", { action });
}
