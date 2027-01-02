import { LaunchProps } from "@raycast/api";
import { PropagationList } from "./propagation-list";

export default function Command(props: LaunchProps<{ arguments: Arguments.Propagation }>) {
  return <PropagationList initial={props.arguments.domain} />;
}
