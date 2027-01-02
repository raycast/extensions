import { LaunchProps } from "@raycast/api";
import { InstanceList, Start } from "./instance-list";

export default function StopInstance({ launchContext }: LaunchProps<{ launchContext?: Start }>) {
  return <InstanceList command="stop" folder={launchContext?.folder} />;
}
