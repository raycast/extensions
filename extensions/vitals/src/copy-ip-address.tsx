import { Clipboard, showHUD } from "@raycast/api";
import { Network } from "./lib/types";
import { showFailure, vitals } from "./lib/vitals";

export default async function CopyIPAddress() {
  try {
    const network = await vitals<Network>(["network"]);
    if (!network.ip_address) {
      await showHUD("This Mac isn't connected to a network");
      return;
    }
    await Clipboard.copy(network.ip_address);
    await showHUD(`Copied ${network.ip_address}`);
  } catch (error) {
    await showFailure(error, "Couldn't read the IP address");
  }
}
