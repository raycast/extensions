import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import type { MediaKind } from "./api";

export function Result({
  kind,
  prompt,
  url,
}: {
  kind: MediaKind;
  prompt: string;
  url: string;
}) {
  const markdown =
    kind === "image"
      ? `![Generated image](${url})\n\n**Prompt:** ${prompt}\n\nThe image link is signed and temporary, so download it if you want to keep it.`
      : `Your video is ready.\n\n**Prompt:** ${prompt}\n\n[Open the video](${url})\n\nThe video link is signed and temporary, so download it if you want to keep it.`;

  return (
    <Detail
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser
            title={kind === "image" ? "Open Image" : "Open Video"}
            url={url}
            icon={Icon.Globe}
          />
          <Action.CopyToClipboard
            title="Copy URL"
            content={url}
            icon={Icon.Clipboard}
          />
          {kind === "image" && (
            <Action.CopyToClipboard
              title="Copy Markdown"
              content={`![${prompt}](${url})`}
              icon={Icon.Text}
            />
          )}
        </ActionPanel>
      }
    />
  );
}
