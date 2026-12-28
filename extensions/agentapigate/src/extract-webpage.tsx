import {
  Action,
  ActionPanel,
  Detail,
  getPreferenceValues,
  Icon,
  LaunchProps,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { extractWebpageToMarkdown } from "./lib/api";

export default function ExtractWebpageCommand(
  props: LaunchProps<{ arguments: Arguments.ExtractWebpage }>,
) {
  const { apiKey } = getPreferenceValues<Preferences.ExtractWebpage>();
  const targetUrl = props.arguments.url;

  const { data, isLoading, error, revalidate } = usePromise(
    async (url: string, key: string) => {
      const res = await extractWebpageToMarkdown({ url, apiKey: key });
      const header = res.title ? `# ${res.title}\n\n` : "";
      return `${header}${res.markdown}`;
    },
    [targetUrl, apiKey],
    {
      onError(err) {
        void showFailureToast(err, { title: "Extraction failed" });
      },
    },
  );

  const markdown = error
    ? `## Extraction Error\n\n\`${error.message}\``
    : (data ?? "Extracting clean Markdown...");

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Markdown" content={markdown} />
          <Action.OpenInBrowser title="Open Original URL" url={targetUrl} />
          <Action
            title="Retry"
            icon={Icon.RotateClockwise}
            onAction={revalidate}
          />
          <Action
            title="Open Extension Preferences"
            icon={Icon.Gear}
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    />
  );
}
