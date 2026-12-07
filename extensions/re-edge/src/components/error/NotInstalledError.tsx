import { Action, ActionPanel, Detail } from "@raycast/api";
import { isStableVersion } from "../../utils/appUtils";
import { getDownloadText } from "../../utils/messageUtils";

export function NotInstalledError() {
  const downloadUrl = isStableVersion()
    ? "https://www.microsoft.com/en-us/edge/download"
    : "https://www.microsoft.com/en-us/edge/download/insider";

  return (
    <Detail
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Download Microsoft Edge" url={downloadUrl} />
        </ActionPanel>
      }
      markdown={getDownloadText()}
    />
  );
}
