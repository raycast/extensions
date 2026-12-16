import { Action, ActionPanel, Detail, Icon, Keyboard, openExtensionPreferences } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { BrightDataError, readPage } from "../lib/brightdata";

const MAX_DISPLAY_CHARS = 200000;

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Shows a page as Markdown. Pass navigationTitle only when the view is pushed from another screen. */
export function PageDetail({ url, navigationTitle }: { url: string; navigationTitle?: string }) {
  const { data, isLoading, error } = useCachedPromise(readPage, [url], {
    failureToastOptions: { title: "Could not read the page" },
  });

  const markdown = data && data.length > MAX_DISPLAY_CHARS ? `${data.slice(0, MAX_DISPLAY_CHARS)}\n\n…` : data;
  const body = error
    ? `## Could not read the page\n\n${error.message}`
    : (markdown ?? (isLoading ? "" : "_The page returned no readable content._"));

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={navigationTitle}
      markdown={body}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Link title="URL" target={url} text={hostOf(url)} />
          {data ? <Detail.Metadata.Label title="Length" text={`${data.length.toLocaleString()} characters`} /> : null}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          {data ? <Action.CopyToClipboard title="Copy Markdown" content={data} /> : null}
          {data ? <Action.Paste title="Paste Markdown" content={data} /> : null}
          <Action.OpenInBrowser url={url} />
          <Action.CopyToClipboard title="Copy URL" content={url} shortcut={Keyboard.Shortcut.Common.Copy} />
          {error instanceof BrightDataError && error.status === 401 ? (
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          ) : null}
        </ActionPanel>
      }
    />
  );
}
