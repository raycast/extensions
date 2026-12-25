import { LaunchProps } from "@raycast/api";
import { quickCommand } from "./feedback";

export default function Command({ arguments: { mode } }: LaunchProps<{ arguments: Partial<Arguments.SwitchMode> }>) {
  return quickCommand("mode", mode || "toggle");
}
