import { Action, ActionPanel, Detail, getPreferenceValues, LaunchProps, showToast, Toast } from "@raycast/api";
import { useEffect, useState } from "react";
import { extractWebpageToMarkdown } from "./lib/api";

export default function ExtractWebpageCommand(props: LaunchProps<{ arguments: Arguments.ExtractWebpage }>) {
  const { apiKey } = getPreferenceValues<Preferences.ExtractWebpage>();
  const targetUrl = props.arguments.url;
  const [markdown, setMarkdown] = useState<string>("Extracting clean Markdown...");
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    extractWebpageToMarkdown({ url: targetUrl, apiKey })
      .then((res) => {
        if (!cancelled) {
          const header = res.title ? `# ${res.title}\n\n` : "";
          setMarkdown(`${header}${res.markdown}`);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          const message = error instanceof Error ? error.message : String(error);
          setMarkdown(`## Extraction Error\n\n\`${message}\``);
          showToast({
            style: Toast.Style.Failure,
            title: "Extraction failed",
            message,
          });
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [targetUrl, apiKey]);

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Markdown" content={markdown} />
          <Action.OpenInBrowser title="Open Original URL" url={targetUrl} />
        </ActionPanel>
      }
    />
  );
}
