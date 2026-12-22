import { showToast, Toast } from "@raycast/api";
import { tailscale } from "./lib/cli";
import { errorMessage, isSetupError } from "./lib/cli-errors";
import { reportWindowlessFailure } from "./lib/errors";

export default async function ToggleDNS() {
  try {
    await showToast({
      style: Toast.Style.Animated,
      title: "Reading Tailscale DNS setting",
    });

    const current = await readAcceptDns();
    const next = current === "true" ? "false" : "true";

    await showToast({
      style: Toast.Style.Animated,
      title: next === "true" ? "Enabling Tailscale DNS" : "Disabling Tailscale DNS",
    });

    await tailscale(["set", `--accept-dns=${next}`]);

    await showToast({
      style: Toast.Style.Success,
      title: `Tailscale DNS ${next === "true" ? "enabled" : "disabled"}`,
      message: `accept-dns is now ${next}`,
    });
  } catch (err) {
    await reportWindowlessFailure(err, "Failed to toggle Tailscale DNS");
  }
}

async function readAcceptDns(): Promise<"true" | "false"> {
  try {
    const value = await tailscale(["get", "accept-dns"]);
    if (value !== "true" && value !== "false") {
      throw new Error(`Unexpected output from \`tailscale get accept-dns\`: "${value}"`);
    }
    return value;
  } catch (err) {
    if (isSetupError(err)) throw err;
    throw new Error(
      [
        "Could not read the accept-dns setting.",
        "",
        errorMessage(err),
        "",
        "If your Tailscale CLI is older, it may not support `tailscale get`; updating Tailscale may fix this.",
      ].join("\n"),
    );
  }
}
