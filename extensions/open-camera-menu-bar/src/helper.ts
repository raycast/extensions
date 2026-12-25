import fs from "fs";
import path from "path";
import { environment } from "@raycast/api";

export type GridCameraConfig = {
  vertical: boolean;
  horizontal: boolean;
  mirror: boolean;
};

/**
 * Opens the camera window with grid lines, or brings it to the front when it is already open.
 * Rejects when the window can't be started.
 */
export async function openGridCamera({ vertical, horizontal, mirror }: GridCameraConfig) {
  fs.mkdirSync(environment.supportPath, { recursive: true });
  const lockPath = path.join(environment.supportPath, "camera-window.lock");

  const { openCamera } = await import("swift:../swift/camera-helper");
  await openCamera(vertical, horizontal, mirror, lockPath);
}
