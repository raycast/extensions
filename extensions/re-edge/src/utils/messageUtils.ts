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

export const geNotInstalledMessage = () => `${getApplicationName()} is not installed`;
