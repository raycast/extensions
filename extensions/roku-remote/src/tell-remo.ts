import type { LaunchProps } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { handOffToRemo } from "./lib/remo";

export default async function TellRemo({ arguments: { request } }: LaunchProps<{ arguments: Arguments.TellRemo }>) {
  try {
    await handOffToRemo("ask", request.trim());
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Send Request to Remo" });
  }
}
