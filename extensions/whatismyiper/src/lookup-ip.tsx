import { LaunchProps } from "@raycast/api";
import IpView from "./views/ip-view";

export default function Command(props: LaunchProps<{ arguments: Arguments.LookupIp }>) {
  return <IpView query={props.arguments.query ?? ""} />;
}
