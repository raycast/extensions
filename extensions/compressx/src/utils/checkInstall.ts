import { getApplications, open, showToast, Toast } from "@raycast/api";
import path from "path";
import { run } from "./run";

const DIRECT_BUNDLE_ID = "com.hieudinh.CompressX";
const SETAPP_BUNDLE_ID = "com.hieudinh.Compresto-setapp";
const COMPRESTO_BUNDLE_IDS = [DIRECT_BUNDLE_ID, SETAPP_BUNDLE_ID];

/**
 * Version 1: the options every Compresto release understands.
 * Version 2: presets, resizing, target sizes, GIF frame rate, transparency, AI renaming and copying to the clipboard.
 * The app declares its version with the ComprestoDeeplinkVersion key in its Info.plist.
 */
export const RICH_OPTIONS_VERSION = 2;

export type ComprestoApp = {
  bundleIds: string[];
  /** The lowest version among the installed copies, since either may handle the link. */
  deeplinkVersion: number;
  /** AI renaming is not part of the Setapp build. */
  supportsAIRenaming: boolean;
};

const readDeeplinkVersion = async (appPath: string): Promise<number> => {
  try {
    const plistPath = path.join(appPath, "Contents", "Info.plist");
    const output = await run("/usr/bin/plutil", ["-extract", "ComprestoDeeplinkVersion", "raw", "-o", "-", plistPath]);
    const version = Number.parseInt(output.trim(), 10);
    return Number.isNaN(version) ? 1 : version;
  } catch {
    return 1;
  }
};

/** The installed Compresto apps, or undefined when none is installed. */
export const getComprestoApp = async (): Promise<ComprestoApp | undefined> => {
  const applications = await getApplications();
  const installed = applications.filter(
    ({ bundleId }) => bundleId !== undefined && COMPRESTO_BUNDLE_IDS.includes(bundleId),
  );
  if (installed.length === 0) return undefined;

  const versions = await Promise.all(installed.map((app) => readDeeplinkVersion(app.path)));
  const bundleIds = installed.map((app) => app.bundleId as string);
  return {
    bundleIds,
    deeplinkVersion: Math.min(...versions),
    supportsAIRenaming: bundleIds.includes(DIRECT_BUNDLE_ID),
  };
};

export const supportsRichOptions = (app: ComprestoApp): boolean => app.deeplinkVersion >= RICH_OPTIONS_VERSION;

export const showNotInstalledToast = async (): Promise<void> => {
  await showToast({
    style: Toast.Style.Failure,
    title: "Compresto is not installed",
    message: "Install it from https://compresto.app",
    primaryAction: {
      title: "Go to compresto.app",
      onAction: (toast) => {
        open("https://compresto.app");
        toast.hide();
      },
    },
  });
};
