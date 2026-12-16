import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { downloadQr, Link } from "../api";

export default function QrCode({ link }: { link: Link }) {
  const { data: file, isLoading, error } = usePromise(downloadQr, [link]);

  const markdown = error
    ? `**Could not make the QR code.**\n\n${error.message}`
    : file
      ? `![QR code for ${link.short_url}](${encodeURI(`file://${file}`)}?raycast-height=350)\n\nScans are counted apart from clicks.`
      : "";

  return (
    <Detail
      navigationTitle={`QR Code for ${link.domain}/${link.key}`}
      isLoading={isLoading}
      markdown={markdown}
      actions={
        file ? (
          <ActionPanel>
            <Action.CopyToClipboard
              title="Copy QR Code Image"
              content={{ file }}
            />
            <Action.ShowInFinder path={file} />
            <Action.CopyToClipboard
              title="Copy Short Link"
              content={link.short_url}
              icon={Icon.Link}
            />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}
