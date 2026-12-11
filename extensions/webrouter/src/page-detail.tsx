import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef } from "react";
import { readPage } from "./webrouter";

export function PageDetail({ url, pushed = false }: { url: string; pushed?: boolean }) {
  const abortable = useRef<AbortController>(null);
  const { data, isLoading, error, revalidate } = usePromise(
    (target: string) => readPage(target, abortable.current?.signal),
    [url],
    {
      abortable,
      failureToastOptions: { title: "Could not read page" },
    },
  );

  const markdown = data
    ? data.content
    : error
      ? `# Could not read the page\n\n${error.message}\n\n${url}`
      : `Reading ${url}…`;

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={pushed ? data?.title || url : undefined}
      markdown={markdown}
      metadata={
        data ? (
          <Detail.Metadata>
            {data.title ? <Detail.Metadata.Label title="Title" text={data.title} /> : null}
            <Detail.Metadata.Link title="Source" target={data.url} text={new URL(data.url).hostname} />
            <Detail.Metadata.Label title="Read With" text={data.provider} />
            <Detail.Metadata.Label title="Length" text={`${data.content.length.toLocaleString()} characters`} />
          </Detail.Metadata>
        ) : null
      }
      actions={
        <ActionPanel>
          {data ? <Action.CopyToClipboard title="Copy Markdown" content={data.content} /> : null}
          {error ? <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} /> : null}
          <Action.OpenInBrowser url={url} />
          <Action.CopyToClipboard
            title="Copy URL"
            content={url}
            icon={Icon.Link}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        </ActionPanel>
      }
    />
  );
}
