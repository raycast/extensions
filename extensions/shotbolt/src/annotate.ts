import { getSelectedFinderItems, LaunchProps, open } from "@raycast/api";
import { stat } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { showFailure, withShotbolt } from "./shotbolt";

export default async function Command({
  arguments: { filepath },
}: LaunchProps<{ arguments: Arguments.Annotate }>) {
  try {
    const path = filepath?.startsWith("~/")
      ? join(homedir(), filepath.slice(2))
      : filepath;
    const paths = path
      ? [path]
      : (await getSelectedFinderItems()).map((item) => item.path);
    if (paths.length === 0) {
      await showFailure(
        "No image selected",
        "Select an image in Finder or enter its full path.",
      );
      return;
    }

    for (const path of paths) {
      if (!isAbsolute(path) || !(await stat(path)).isFile()) {
        await showFailure(
          "Invalid image path",
          "Select an image file or enter its full path.",
        );
        return;
      }
    }

    await withShotbolt(async (app) => {
      for (const path of paths) {
        await open(path, app);
      }
    });
  } catch (error) {
    await showFailure("Could not get image files", error);
  }
}
