import { closeMainWindow, showToast, Toast } from "@raycast/api";
import { runAppleScript, showFailureToast } from "@raycast/utils";
import { gone, listSpaces, noWindow, notRunning, spaceRows, type Space } from "./orb";

const orb = "surf.orb.Orb";

export async function run(script: string, ...args: string[]) {
  try {
    return await runAppleScript(script, [orb, ...args], { language: "JavaScript", timeout: 60_000 });
  } catch (error) {
    if (String(error).includes("-1743")) {
      throw new Error("Allow Raycast to control Orb in System Settings > Privacy & Security > Automation.");
    }
    if (String(error).includes("timed out")) {
      throw new Error("Orb did not answer. If macOS asks whether Raycast may control Orb, allow it and try again.");
    }
    throw error;
  }
}

export function problem(result: string, goneTitle: string) {
  if (result === notRunning) return "Orb is not running";
  if (result === noWindow) return "No Orb window is open";
  if (result === gone) return goneTitle;
}

export async function spaces(): Promise<Space[] | string> {
  const output = await run(listSpaces);
  return problem(output, "") ?? spaceRows(output);
}

export async function perform(script: string, goneTitle: string, ...args: string[]) {
  const title = problem(await run(script, ...args), goneTitle);
  if (title) throw new Error(title);
}

export async function act(script: string, goneTitle: string, ...args: string[]) {
  try {
    const title = problem(await run(script, ...args), goneTitle);
    if (title) return void (await showToast({ style: Toast.Style.Failure, title }));
    await closeMainWindow();
  } catch (error) {
    await showFailureToast(error, { title: "Orb could not do that" });
  }
}
