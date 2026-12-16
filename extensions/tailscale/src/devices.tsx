import DeviceList from "./components/DeviceList";
import { isMullvad } from "./lib/tailscale";

export default function AllDevices() {
  return <DeviceList filter={(device) => !isMullvad(device)} />;
}
