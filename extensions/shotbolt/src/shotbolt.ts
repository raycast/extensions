import {
  Application,
  closeMainWindow,
  getApplications,
  open,
  environment,
  LaunchType,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

const bundleId = "nl.breukr.shotbolt";

type ShotboltCommand =
  | "all-in-one"
  | "capture-area"
  | "capture-window"
  | "capture-fullscreen"
  | "capture-previous-area"
  | "capture-area-timer"
  | "capture-window-timer"
  | "capture-fullscreen-timer"
  | "scrolling-capture"
  | "capture-text"
  | "record-screen"
  | "record-steps"
  | "open-history"
  | "open-settings"
  | "restore"
  | "annotate-clipboard"
  | "pin-clipboard"
  | "ask"
  | "pin-image-file"
  | "pin-file"
  | "capture-table"
  | "capture-multiple-areas"
  | "copy-last"
  | "run-workflow";

export type ShotboltRequest = [
  command: ShotboltCommand,
  params?: Record<string, string>,
];

async function getShotbolt() {
  const app = (await getApplications()).find(
    ({ bundleId: id }) => id === bundleId,
  );
  if (!app)
    throw new Error("Install Shotbolt from shotbolt.app, then try again.");
  return app;
}

export async function showFailure(title: string, error: unknown) {
  if (environment.launchType === LaunchType.Background) {
    console.error(title, error);
    return;
  }
  await showFailureToast(error, { title });
}

export async function withShotbolt(
  action: (app: Application) => Promise<void>,
) {
  try {
    const app = await getShotbolt();
    await closeMainWindow();
    await action(app);
  } catch (error) {
    await showFailure("Could not open in Shotbolt", error);
  }
}

export async function openShotboltLink(...[command, params]: ShotboltRequest) {
  const url = new URL(`shotbolt://${command}`);
  url.search = new URLSearchParams(params).toString();
  const app = await getShotbolt();
  await closeMainWindow();
  await open(url.href, app);
}

export async function runShotbolt(...request: ShotboltRequest) {
  try {
    await openShotboltLink(...request);
  } catch (error) {
    await showFailure("Could not open in Shotbolt", error);
  }
}
