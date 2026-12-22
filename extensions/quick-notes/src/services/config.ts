// Where Quick Notes keeps its data inside Raycast, and what the preferences say.
import { environment, getPreferenceValues, trash } from "@raycast/api";
import type { Workspace } from "../storage/changes";
import type { FolderEnv } from "../storage/folder";
import { storePaths } from "../storage/store";
import type { StorePaths } from "../storage/store";
import { getRandomColor } from "../utils/utils";

export const dataPaths = (): StorePaths => storePaths(environment.supportPath);

/** The Auto Save Location from the preferences, if one is set. */
export const autoSaveFolder = (): string | undefined => getPreferenceValues<Preferences>().fileLocation || undefined;

/** What the folder code needs to work on `folder` from inside Raycast. */
export const folderEnv = (folder: string): FolderEnv => ({
  paths: dataPaths(),
  folder,
  trash: async (filePaths) => {
    await trash(filePaths);
  },
  tagColor: () => getRandomColor().name,
});

export const workspace = (): Workspace => {
  const folder = autoSaveFolder();
  return { paths: dataPaths(), folder: folder ? folderEnv(folder) : undefined };
};
