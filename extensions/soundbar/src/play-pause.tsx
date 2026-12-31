import { change } from "./lib/soundbar";

export default async function PlayPause() {
  await change(["play-pause"], "Couldn't play or pause");
}
