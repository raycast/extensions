import { LaunchProps, showHUD } from "@raycast/api";
import { parseAddress } from "./lib/address";
import { connectAddress, notifyFailure, reportError } from "./lib/subspace";
import { RemoteProtocol } from "./lib/types";

export default async function QuickConnect(props: LaunchProps<{ arguments: Arguments.QuickConnect }>) {
  const parsed = parseAddress(props.arguments.address);
  if (!parsed) {
    await notifyFailure("Not an address Subspace can open", "Use host, host:port, vnc://host or rdp://host");
    return;
  }
  // A scheme in the address wins over the dropdown; VNC when neither says.
  const protocol: RemoteProtocol = parsed.protocol ?? (props.arguments.protocol as RemoteProtocol | undefined) ?? "vnc";
  try {
    // Subspace asks for confirmation before it connects to an address that is not saved.
    await connectAddress(parsed.host, parsed.port, protocol);
    await showHUD(`Opening ${parsed.host} in Subspace`);
  } catch (error) {
    await reportError("Could not connect", error);
  }
}
