import { open, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { asDroppyError, DroppyError, DROPPY_WEBSITE, openDroppy, openDroppyLink, openMCPDroplet } from "./droppy";

/** The one action that fixes a refusal: a toast's primary action, or an action in a failure view. */
export type DroppyFix = { title: string; onAction: () => void | Promise<void> };

/** What to tell the user about a refused call, and the one action that fixes it. */
export function describeError(error: DroppyError): { title: string; message: string; fix?: DroppyFix } {
  switch (error.kind) {
    case "not-installed":
      return {
        title: "Droppy Is Not Installed",
        message: "Get Droppy for your Mac first.",
        fix: { title: "Get Droppy", onAction: () => open(DROPPY_WEBSITE) },
      };
    case "mcp-off":
      return {
        title: "Turn On Droppy's MCP Droplet",
        message: "Raycast talks to Droppy through it.",
        fix: { title: "Open MCP Droplet", onAction: () => openMCPDroplet() },
      };
    case "asking":
      return {
        title: "Allow Raycast in Droppy",
        message: "Droppy is asking you now.",
        fix: { title: "Show Droppy", onAction: () => openDroppy() },
      };
    case "not-allowed":
      return {
        title: "Raycast Is Not Allowed in Droppy",
        message: "Allow it in Droppy's MCP droplet.",
        fix: { title: "Open MCP Droplet", onAction: () => openMCPDroplet() },
      };
    case "scope-off":
      return {
        title: `Turn On “${error.scopeTitle ?? "this permission"}”`,
        message: "It's in Droppy's MCP droplet.",
        fix: { title: "Open MCP Droplet", onAction: () => openMCPDroplet() },
      };
    case "locked":
      return { title: "Your Mac Is Locked", message: "Unlock it, then try again." };
    case "unavailable": {
      const name = error.scopeTitle;
      const storeID = error.dropletID;
      return {
        title: name ? `Turn On ${name}` : "This Droplet Is Off",
        message: "It's in Droppy's Droplet Store.",
        fix: storeID
          ? { title: "Open in Droplet Store", onAction: () => openDroppyLink(`store/${storeID}`) }
          : { title: "Open Droppy", onAction: () => openDroppy() },
      };
    }
    case "busy":
      return { title: "Droppy Is Busy", message: error.message };
    case "timeout":
      return {
        title: "Droppy Didn't Answer",
        message: "It took too long. Try again.",
        fix: { title: "Open Droppy", onAction: () => openDroppy() },
      };
    default:
      return { title: "Droppy Couldn't Do That", message: error.message };
  }
}

/** A failure toast that names the fix: Raycast's own failure toast, with Droppy's wording and fix action. */
export async function showDroppyFailure(error: unknown, title?: string) {
  const droppyError = asDroppyError(error);
  const description = describeError(droppyError);
  await showFailureToast(droppyError, {
    title: title && droppyError.kind === "failed" ? title : description.title,
    message: description.message,
    primaryAction: description.fix,
  });
}

/**
 * Runs one action with a toast that says what is happening, what happened,
 * and, when Droppy refused, how to fix it. Calls Droppy asks the user about
 * say so while they wait.
 */
export async function withToast<T>(
  options: { working: string; done: string | ((result: T) => string); asksInDroppy?: boolean },
  action: () => Promise<T>,
): Promise<T | undefined> {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: options.working,
    message: options.asksInDroppy ? "Confirm in Droppy" : undefined,
  });
  try {
    const result = await action();
    toast.style = Toast.Style.Success;
    toast.title = typeof options.done === "function" ? options.done(result) : options.done;
    toast.message = undefined;
    return result;
  } catch (error) {
    const droppyError = asDroppyError(error);
    const description = describeError(droppyError);
    toast.style = Toast.Style.Failure;
    toast.title = description.title;
    toast.message = description.message;
    if (description.fix) toast.primaryAction = description.fix;
    return undefined;
  }
}

/** For no-view commands: a HUD on success, a toast with the fix on failure. */
export async function runInBackground<T>(hud: string | ((result: T) => string), action: () => Promise<T>) {
  try {
    const result = await action();
    await showHUD(typeof hud === "function" ? hud(result) : hud);
  } catch (error) {
    await showDroppyFailure(error);
  }
}
