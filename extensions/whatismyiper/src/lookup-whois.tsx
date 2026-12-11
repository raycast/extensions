import { LaunchProps } from "@raycast/api";
import WhoisView from "./views/whois-view";

export default function Command(props: LaunchProps<{ arguments: Arguments.LookupWhois }>) {
  return <WhoisView query={props.arguments.query} />;
}
