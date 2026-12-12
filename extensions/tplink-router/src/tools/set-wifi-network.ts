import { Tool } from "@raycast/api";
import { setWifi, type WifiForm } from "../lib/api";
import { wifiLabel } from "../lib/format";
import { withRouter } from "../lib/session";

type Input = {
  /** The network, as get-router-status names it: "wireless_2g" and "wireless_5g" are the main Wi-Fi, "guest_2g" and "guest_5g" the guest network. */
  network: WifiForm;
  /** true turns the network on, false turns it off. */
  on: boolean;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: `Turn ${input.on ? "on" : "off"} ${wifiLabel(input.network)} Wi-Fi?`,
  info: [{ name: "Network", value: wifiLabel(input.network) }],
});

/** Turns one Wi-Fi network of the router on or off. */
export default async function tool(input: Input) {
  await withRouter((client) => setWifi(client, input.network, { enabled: input.on }));
  return `${wifiLabel(input.network)} is ${input.on ? "on" : "off"}`;
}
