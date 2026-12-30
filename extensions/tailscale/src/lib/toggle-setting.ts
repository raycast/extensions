import { showToast, Toast } from "@raycast/api";
import { tailscale } from "./cli";
import { errorMessage, isSetupError } from "./cli-errors";
import { reportWindowlessFailure } from "./errors";

type BooleanSetting = {
  name: string;
  readingTitle: string;
  enablingTitle: string;
  disablingTitle: string;
  enabledTitle: string;
  disabledTitle: string;
  failureTitle: string;
};

export async function toggleBooleanSetting(setting: BooleanSetting): Promise<void> {
  try {
    await showToast({
      style: Toast.Style.Animated,
      title: setting.readingTitle,
    });

    const current = await readBooleanSetting(setting.name);
    const next = current === "true" ? "false" : "true";

    await showToast({
      style: Toast.Style.Animated,
      title: next === "true" ? setting.enablingTitle : setting.disablingTitle,
    });

    await tailscale(["set", `--${setting.name}=${next}`]);

    await showToast({
      style: Toast.Style.Success,
      title: next === "true" ? setting.enabledTitle : setting.disabledTitle,
      message: `${setting.name} is now ${next}`,
    });
  } catch (err) {
    await reportWindowlessFailure(err, setting.failureTitle);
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
