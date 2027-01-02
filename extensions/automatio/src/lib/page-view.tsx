import { Action, ActionPanel, Detail, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getClient } from "./automatio";
import { ErrorActions } from "./error-actions";

export function PageView({ url, navigationTitle }: { url: string; navigationTitle?: string }) {
  const { data, error, isLoading, revalidate } = usePromise((address: string) => getClient().readPage(address), [url], {
    failureToastOptions: { title: "Could not read the page" },
  });
  const content = data?.content.trim();

  return (
    <Detail
      navigationTitle={navigationTitle}
      isLoading={isLoading}
      markdown={
        error
          ? `# Could not read the page\n\n${error.message}`
          : isLoading
            ? `Reading ${url}`
            : content || "This page has no text that can be read."
      }
      metadata={
        data && (
          <Detail.Metadata>
            {data.title && <Detail.Metadata.Label title="Title" text={data.title} />}
            <Detail.Metadata.Link title="Address" target={url} text={new URL(url).hostname} />
            <Detail.Metadata.Label title="Characters" text={data.content.length.toLocaleString("en-US")} />
          </Detail.Metadata>
        )
      }
      actions={
        error ? (
          <ErrorActions error={error} onRetry={revalidate} />
        ) : (
          <ActionPanel>
            {content && <Action.CopyToClipboard title="Copy Page as Markdown" content={content} />}
            {content && <Action.Paste title="Paste Page as Markdown" content={content} />}
            <Action.OpenInBrowser url={url} shortcut={Keyboard.Shortcut.Common.Open} />
          </ActionPanel>
        )
      }
    />
  );
}
