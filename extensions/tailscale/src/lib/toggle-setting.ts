import { showToast, Toast } from "@raycast/api";
import { tailscale } from "./cli";
import { errorMessage, isSetupError } from "./cli-errors";
import { reportWindowlessFailure } from "./errors";

type BooleanSetting = {
  name: string;
  label: string;
};

export async function toggleBooleanSetting({ name, label }: BooleanSetting): Promise<void> {
  try {
    await showToast({
      style: Toast.Style.Animated,
      title: `Reading ${label} setting`,
    });

    const current = await readBooleanSetting(name);
    const next = current === "true" ? "false" : "true";

    await showToast({
      style: Toast.Style.Animated,
      title: `${next === "true" ? "Enabling" : "Disabling"} ${label}`,
    });

    await tailscale(["set", `--${name}=${next}`]);

    await showToast({
      style: Toast.Style.Success,
      title: `${label} ${next === "true" ? "enabled" : "disabled"}`,
      message: `${name} is now ${next}`,
    });
  } catch (err) {
    await reportWindowlessFailure(err, `Failed to toggle ${label}`);
  }
}

async function readBooleanSetting(name: string): Promise<"true" | "false"> {
  try {
    const value = await tailscale(["get", name]);
    if (value !== "true" && value !== "false") {
      throw new Error(`Unexpected output from \`tailscale get ${name}\`: "${value}"`);
    }
    return value;
  } catch (err) {
    if (isSetupError(err)) throw err;
    throw new Error(
      [
        `Could not read the ${name} setting.`,
        "",
        errorMessage(err),
        "",
        "If your Tailscale CLI is older, it may not support `tailscale get`; updating Tailscale may fix this.",
      ].join("\n"),
    );
  }
}
