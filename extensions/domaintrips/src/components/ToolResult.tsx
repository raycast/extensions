import { Action, ActionPanel, Detail, Icon, Keyboard, openExtensionPreferences, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef } from "react";
import { runTool, SITE_URL, ToolError } from "../lib/api";
import { code, escapeMarkdown, metadataFields, rawJson, toMarkdown } from "../lib/format";

type Props = {
  slug: string;
  title: string;
  target: string;
  body: Record<string, unknown>;
  nested?: boolean;
};

function errorText(error: Error): string {
  return error instanceof ToolError ? error.message : "Something went wrong.";
}

function errorHint(error: Error): string {
  if (!(error instanceof ToolError) || error.status === 0) return "Check your internet connection and try again.";
  if (error.status === 401) return "Check the API key in the extension preferences.";
  if (error.status === 402) return "Your DomainTrips account has run out of credits.";
  if (error.status === 429) return "Too many checks at once. Wait a minute and try again.";
  return "";
}

function RawJson({ title, json }: { title: string; json: string }) {
  return (
    <Detail
      navigationTitle={title}
      markdown={"```json\n" + json + "\n```"}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy JSON" icon={Icon.Clipboard} content={json} />
        </ActionPanel>
      }
    />
  );
}

export default function ToolResult({ slug, title, target, body, nested }: Props) {
  const navigationTitle = nested ? title : undefined;
  const abortable = useRef<AbortController>(null);
  const retry = useRef<(() => void) | undefined>(undefined);
  const { data, isLoading, error, revalidate } = usePromise(
    async (toolSlug: string, toolBody: Record<string, unknown>) =>
      runTool(toolSlug, toolBody, abortable.current?.signal),
    [slug, body],
    {
      abortable,
      onError: (e) => {
        showToast({
          style: Toast.Style.Failure,
          title: `${title} failed`,
          message: errorText(e),
          primaryAction: {
            title: "Retry",
            onAction: (toast) => {
              toast.hide();
              retry.current?.();
            },
          },
        });
      },
    },
  );
  retry.current = revalidate;

  if (error) {
    const hint = errorHint(error);
    return (
      <Detail
        navigationTitle={navigationTitle}
        markdown={`# ${title} failed\n\n${code(target)}\n\n${escapeMarkdown(errorText(error))}${hint ? `\n\n${hint}` : ""}`}
        actions={
          <ActionPanel>
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            <Action.OpenInBrowser title="Manage API Keys" icon={Icon.Key} url={`${SITE_URL}/dashboard/api-keys`} />
            <Action.OpenInBrowser title="View Plans" icon={Icon.CreditCard} url={`${SITE_URL}/pricing`} />
          </ActionPanel>
        }
      />
    );
  }

  const result = data?.data;
  if (!result) {
    return (
      <Detail
        isLoading={isLoading}
        navigationTitle={navigationTitle}
        markdown={`# ${title}\n\nChecking ${code(target)}…`}
      />
    );
  }

  const json = rawJson(result);
  const credits = data?.credits;

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={navigationTitle}
      markdown={toMarkdown(title, target, result)}
      metadata={
        <Detail.Metadata>
          {metadataFields(result).map((field) => (
            <Detail.Metadata.Label key={field.title} title={field.title} text={field.text} />
          ))}
          <Detail.Metadata.Separator />
          {credits?.charged !== undefined && (
            <Detail.Metadata.Label title="Credits Used" text={String(credits.charged)} />
          )}
          {credits?.remaining !== undefined && (
            <Detail.Metadata.Label title="Credits Left" text={credits.remaining.toLocaleString("en-US")} />
          )}
          <Detail.Metadata.Label title="Cached" text={data?.cached ? "Yes" : "No"} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.Push title="Show Raw JSON" icon={Icon.Code} target={<RawJson title={title} json={json} />} />
          <Action.CopyToClipboard
            title="Copy JSON"
            icon={Icon.Clipboard}
            content={json}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          <Action.CopyToClipboard title="Copy Target" icon={Icon.Clipboard} content={target} />
          <Action
            title="Run Again"
            icon={Icon.ArrowClockwise}
            onAction={revalidate}
            shortcut={Keyboard.Shortcut.Common.Refresh}
          />
          <Action.OpenInBrowser title="Open DomainTrips" icon={Icon.Globe} url={SITE_URL} />
        </ActionPanel>
      }
    />
  );
}
