import { LaunchProps } from "@raycast/api";
import { InstanceList, Start } from "./instance-list";

export default function BrowseInstances({ launchContext }: LaunchProps<{ launchContext?: Start }>) {
  return <InstanceList command="browse" {...launchContext} />;
}
