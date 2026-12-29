import { LaunchProps } from "@raycast/api";
import { copy } from "./copy";
import { openLink } from "./open-link";

export default function Command({ launchContext }: LaunchProps) {
  return launchContext === undefined ? copy("raw") : openLink(launchContext);
}
