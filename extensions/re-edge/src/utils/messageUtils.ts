import { getApplicationImage, getApplicationName, isStableVersion } from "./appUtils";

export const getDownloadText = () => `
# Error: ${getApplicationName()} is not installed

This extension requires ${getApplicationName()}.

${
  isStableVersion()
    ? `Download it from [microsoft.com/edge](https://www.microsoft.com/en-us/edge/download), or press Enter to open the download page.`
    : `Download ${getApplicationName()} from [Microsoft Edge Insider](https://www.microsoft.com/en-us/edge/download/insider).`
}

![${getApplicationName()}](${getApplicationImage()})
`;

export const getNoResourcesText = (resourcesName: string) => `
# ${getApplicationName()} has no ${resourcesName}.

![${getApplicationName()}](${getApplicationImage()})
`;

export const getNoBookmarksText = () => getNoResourcesText("bookmarks");
export const getNoCollectionsText = () => getNoResourcesText("collections");
export const getNoHistoryText = () => getNoResourcesText("history");
export const getNoWorkspacesText = () => getNoResourcesText("workspaces");

export const getUnknownErrorText = () => `
# Something went wrong!

![${getApplicationName()}](${getApplicationImage()})
`;

export const geNotInstalledMessage = () => `${getApplicationName()} is not installed`;
export const getNoBookmarksMessage = () => `${getApplicationName()} has no bookmarks.`;
export const getNoWorkspacesMessage = () => `${getApplicationName()} has no workspaces.`;
