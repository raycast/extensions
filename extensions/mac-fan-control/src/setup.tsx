import { Action, Icon } from "@raycast/api";
import { needsSetup } from "./install";
import { openCommand } from "./launch";

const TITLE = "Set up Fan Control…";
const OPEN_FAILURE = "Could not open Set Up Fan Control";

// The menu bar shows setup as a plain item, not an Action, so the label and the
// launch live here for both to share.
export const SETUP_LABEL = TITLE;
export const openSetup = () => openCommand("fan-control-setup", OPEN_FAILURE);

// Every command that needs the helper points at the same setup command, so the
// title and the failure message live here instead of being repeated per view.
export function SetupAction() {
  return <Action title={TITLE} icon={Icon.Download} onAction={openSetup} />;
}

// The toast equivalent, for commands that report a failure instead of rendering
// one: only a missing helper or rule offers the fix, any other error does not.
export function setupPrimaryAction(error: unknown) {
  if (!needsSetup(error)) return undefined;
  return { title: "Set up Fan Control", onAction: openSetup };
}
