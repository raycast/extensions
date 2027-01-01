import type { LaunchProps } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { handOffToRemo } from "./lib/remo";

export default async function PlayOnTV({
  arguments: { title, channel },
}: LaunchProps<{ arguments: Arguments.PlayOnTv }>) {
  try {
    await handOffToRemo("play", title.trim(), channel);
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Send Playback to Remo" });
  }
}
