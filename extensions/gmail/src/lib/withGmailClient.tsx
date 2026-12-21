import {
  Action,
  ActionPanel,
  Detail,
  environment,
  Icon,
  LaunchType,
  MenuBarExtra,
  openExtensionPreferences,
} from "@raycast/api";
import { ReactElement } from "react";
import { getAuthorizedGmailClient } from "./gmail";
import { gmail_v1 } from "@googleapis/gmail";
import { showFailureToast, usePromise } from "@raycast/utils";
import { MissingOAuthClientIdError } from "./oauth";
import { getErrorMessage } from "./utils";

let gmail: gmail_v1.Gmail | null = null;

export function withGmailClient(component: ReactElement) {
  const { error } = usePromise(
    async () => {
      if (!gmail) {
        gmail = await getAuthorizedGmailClient();
      }
      return gmail;
    },
    [],
    {
      execute: !gmail,
      onError: (err) => {
        if (environment.launchType === LaunchType.Background) {
          console.error(err);
        } else if (!(err instanceof MissingOAuthClientIdError)) {
          showFailureToast(err);
        }
      },
    },
  );

  if (!gmail) {
    if (error) {
      const isMissingClientId = error instanceof MissingOAuthClientIdError;
      const errorMessage = getErrorMessage(error);

      if (environment.commandMode === "view") {
        const markdown = isMissingClientId
          ? "# Google OAuth Client ID Required\n\nPlease configure your **OAuth Client ID** in the Gmail extension preferences to connect your account."
          : `# Failed to Authorize Gmail\n\n${errorMessage}`;
        return (
          <Detail
            markdown={markdown}
            actions={
              <ActionPanel>
                <Action
                  title="Open Extension Preferences"
                  icon={Icon.Gear}
                  onAction={() => openExtensionPreferences()}
                />
              </ActionPanel>
            }
          />
        );
      } else if (environment.commandMode === "menu-bar") {
        return (
          <MenuBarExtra icon={"gmail.svg"} tooltip={isMissingClientId ? "Gmail Setup Required" : "Gmail Error"}>
            <MenuBarExtra.Item
              title={isMissingClientId ? "OAuth Client ID Required" : `Error: ${errorMessage}`}
              icon={Icon.ExclamationMark}
            />
            <MenuBarExtra.Item
              title="Open Extension Preferences"
              icon={Icon.Gear}
              shortcut={{ modifiers: ["cmd"], key: "," }}
              onAction={() => openExtensionPreferences()}
            />
          </MenuBarExtra>
        );
      }
    }

    if (environment.commandMode === "view") {
      // Using the <List /> component makes the placeholder buggy
      return <Detail isLoading />;
    } else if (environment.commandMode === "menu-bar") {
      return <MenuBarExtra isLoading />;
    } else {
      console.error("`withGmailClient` is only supported in `view` and `menu-bar` mode");
      return null;
    }
  }

  return component;
}

export function getGMailClient() {
  if (!gmail) {
    throw new Error("withGmailClient must be used when authenticated");
  }

  return { gmail };
}
