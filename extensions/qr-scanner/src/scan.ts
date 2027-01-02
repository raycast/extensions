import {
  closeMainWindow,
  environment,
  getPreferenceValues,
  launchCommand,
  LaunchType,
  open,
  showHUD,
} from "@raycast/api";
import { execFile } from "child_process";
import { randomUUID } from "crypto";
import { existsSync, mkdirSync, rmSync } from "fs";
import { join } from "path";
import { promisify } from "util";
import { decode, hasScreenAccess } from "swift:../swift";
import { classify } from "./classify";
import { COPY, SCREEN_SETTINGS_URL, SCREENCAPTURE, SCREENCAPTURE_ARGS } from "./constants";
import { runDefaultAction } from "./entry";
import { saveCodes } from "./history";

const run = promisify(execFile);

const capture = async () => {
  mkdirSync(environment.supportPath, { recursive: true });
  const path = join(environment.supportPath, `${randomUUID()}.png`);
  await run(SCREENCAPTURE, [...SCREENCAPTURE_ARGS, path]).catch(() => undefined);
  return existsSync(path) ? path : undefined;
};

const read = async (path: string) => {
  try {
    return await decode(path);
  } finally {
    rmSync(path, { force: true });
  }
};

export const errorText = (error: unknown) =>
  `${COPY.scanFailed}: ${error instanceof Error ? error.message : String(error)}`;

export const present = async (values: string[], nothingFound: string) => {
  if (values.length === 0) return showHUD(nothingFound);
  const entries = await saveCodes(await Promise.all(values.map(classify)));
  const { singleCode } = getPreferenceValues<ExtensionPreferences>();
  if (entries.length === 1 && singleCode === "act") return runDefaultAction(entries[0]);
  await launchCommand({ name: "qr-codes", type: LaunchType.UserInitiated, context: { entries } });
};

const Command = async () => {
  await closeMainWindow();
  try {
    const path = await capture();
    if (!path) return;

    const values = await read(path);
    if (values.length === 0 && !(await hasScreenAccess())) {
      await open(SCREEN_SETTINGS_URL);
      return showHUD(COPY.permissionNeeded);
    }
    await present(values, COPY.nothingFound);
  } catch (error) {
    await showHUD(errorText(error));
  }
};

export default Command;
