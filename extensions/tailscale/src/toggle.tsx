import { updateCommandMetadata } from "@raycast/api";
import { reportWindowlessFailure } from "./lib/errors";
import { connect, disconnect } from "./lib/connection";
import { isConnected } from "./lib/tailscale";

export default async function Toggle() {
  let connected: boolean;
  try {
    connected = await isConnected();
  } catch (error) {
    const subtitle = await reportWindowlessFailure(error, "Couldn’t read Tailscale’s status");
    await updateCommandMetadata({ subtitle });
    return;
  }
  await (connected ? disconnect() : connect());
}
