import { Action, Icon } from "@raycast/api";
import { Account, Credentials } from "../platforms/platform";

export function needsYouTubeKey(accounts: Account[], credentials: Credentials) {
  return !credentials.youtubeApiKey?.trim() && accounts.some((account) => account.platform === "youtube");
}

export function profileActions(
  account: Account,
  showYouTubeSetup: boolean,
  refresh: () => Promise<void>,
  title = "Open Profile",
) {
  return (
    <>
      <Action.OpenInBrowser title={title} url={account.url} />
      {showYouTubeSetup && (
        <Action.OpenInBrowser
          title="Open Google Cloud Console"
          url="https://console.cloud.google.com/apis/credentials"
        />
      )}
      <Action title="Refresh Now" icon={Icon.ArrowClockwise} onAction={refresh} />
    </>
  );
}
