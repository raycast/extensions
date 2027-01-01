import { showHUD, showToast, Toast, updateCommandMetadata } from "@raycast/api";
import { tailscale } from "./cli";
import { reportWindowlessFailure } from "./errors";
import { connectAndWait } from "./tailscale";

type Outcome = { hud: string; subtitle: string };

async function runConnectionCommand(progress: string, failureTitle: string, work: () => Promise<Outcome>) {
  await showToast({ style: Toast.Style.Animated, title: progress });
  let subtitle: string;
  try {
    const outcome = await work();
    subtitle = outcome.subtitle;
    await showHUD(outcome.hud);
  } catch (error) {
    subtitle = await reportWindowlessFailure(error, failureTitle);
  }
  await updateCommandMetadata({ subtitle });
}

export function connect() {
  return runConnectionCommand("Connecting", "Couldn’t connect", async () => {
    const { MagicDNSSuffix } = await connectAndWait();
    const message = `Connected on ${MagicDNSSuffix}`;
    return { hud: message, subtitle: message };
  });
}

export function disconnect() {
  return runConnectionCommand("Disconnecting", "Couldn’t disconnect", async () => {
    await tailscale(["down"]);
    return { hud: "Disconnected", subtitle: "Tailscale" };
  });
}
