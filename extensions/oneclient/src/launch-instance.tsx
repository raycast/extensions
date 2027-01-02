import { LaunchProps } from "@raycast/api";
import { InstanceList, Start } from "./instance-list";

export default function LaunchInstance({ launchContext }: LaunchProps<{ launchContext?: Start }>) {
  return <InstanceList command="launch" folder={launchContext?.folder} />;
}
