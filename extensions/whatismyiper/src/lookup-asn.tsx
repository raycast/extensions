import { LaunchProps } from "@raycast/api";
import AsnView from "./views/asn-view";

export default function Command(props: LaunchProps<{ arguments: Arguments.LookupAsn }>) {
  return <AsnView asn={props.arguments.asn} />;
}
