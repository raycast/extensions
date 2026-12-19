import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  openCommandPreferences,
} from "@raycast/api";
import { CLI_DOCS } from "../lib/word-replacements";
import {
  openSpokenlyURL,
  SPOKENLY_SETTINGS_URL,
  WORD_REPLACEMENTS_URL,
} from "../lib/urls";
import { showFailureToast } from "@raycast/utils";

export function ConnectionError({
  message,
  retry,
}: {
  message: string;
  retry: () => Promise<void>;
}) {
  return (
    <Detail
      markdown={`# Spokenly CLI needs attention\n\n${message.replace(/[\\`*_<>]/g, "\\$&")}\n\nIn the Mac app from spokenly.app, open **Settings → Privacy & Updates → Install CLI**. Keep Spokenly running and choose **Retry Connection**.\n\nYou can also open the Word Replacements editor directly.`}
      actions={
        <ActionPanel>
          <Action
            title="Retry Connection"
            icon={Icon.ArrowClockwise}
            onAction={retry}
          />
          <Action.OpenInBrowser title="Read CLI Setup Guide" url={CLI_DOCS} />
          <Action
            title="Open Word Replacements in Spokenly"
            icon={Icon.Text}
            onAction={() =>
              openSpokenlyURL(WORD_REPLACEMENTS_URL).catch((error) =>
                showFailureToast(error, { title: "Could not open Spokenly" }),
              )
            }
          />
          <Action
            title="Open Spokenly Settings"
            icon={Icon.Gear}
            onAction={() =>
              openSpokenlyURL(SPOKENLY_SETTINGS_URL).catch((error) =>
                showFailureToast(error, { title: "Could not open Spokenly" }),
              )
            }
          />
          <Action
            title="Command Preferences"
            icon={Icon.Gear}
            onAction={openCommandPreferences}
          />
        </ActionPanel>
      }
    />
  );
}
