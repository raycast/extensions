import {
  Action,
  ActionPanel,
  Detail,
  getPreferenceValues,
  Icon,
  LaunchProps,
  openExtensionPreferences,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { extractWebpageToMarkdown, tryValidateSafeHttpUrl } from "./lib/api";

export default function ExtractWebpageCommand(
  props: LaunchProps<{ arguments: Arguments.ExtractWebpage }>,
) {
  const { apiKey } = getPreferenceValues<Preferences.ExtractWebpage>();
  const targetUrl = props.arguments.url;
  const safeBrowserUrl = tryValidateSafeHttpUrl(targetUrl);

  const { data, isLoading, error, revalidate } = usePromise(
    async (url: string, key: string) => {
      const res = await extractWebpageToMarkdown({ url, apiKey: key });
      const header = res.title ? `# ${res.title}\n\n` : "";
      return `${header}${res.markdown}`;
    },
    [targetUrl, apiKey],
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
          {data && !error ? (
            <Action.CopyToClipboard
              title="Copy Markdown"
              icon={Icon.Clipboard}
              content={data}
            />
          ) : null}
          {safeBrowserUrl ? (
            <Action.OpenInBrowser
              title="Open Original URL"
              icon={Icon.Globe}
              url={safeBrowserUrl}
            />
          ) : null}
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
