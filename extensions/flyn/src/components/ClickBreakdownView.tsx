import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { flynClient } from "../lib/auth";
import { formatCount, summarizeClicks, summaryMarkdown } from "../lib/analytics";
import { FLYN_ORIGIN, FlynLink } from "../lib/flyn-api";
import { errorMessage } from "../lib/errors";

async function loadSummary(link: FlynLink) {
  const page = await flynClient().listClicks(link.id, { limit: 1000 });
  const summary = summarizeClicks(page.clicks, {
    total: page.pagination.total,
    hasMore: page.pagination.hasMore,
    advancedAnalytics: page.planLimits.advancedAnalytics,
  });
  return { summary, retentionDays: page.planLimits.retentionDays };
}

export function ClickBreakdownView({ link }: { link: FlynLink }) {
  const { data, isLoading, error, revalidate } = usePromise(loadSummary, [link]);
  const title = link.title || link.slug;

  const markdown = error
    ? `# Could not load clicks\n\n${errorMessage(error)}`
    : data
      ? summaryMarkdown(title, link.shortUrl, data.summary, {
          retentionDays: data.retentionDays,
          linkClicks: link.clicks,
        })
      : "";

  return (
    <Detail
      navigationTitle={`Analytics: ${link.slug}`}
      isLoading={isLoading}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Human Clicks" text={formatCount(link.clicks)} />
          <Detail.Metadata.Label title="QR Scans" text={formatCount(link.qrScans)} />
          <Detail.Metadata.Label title="Bot Clicks Filtered" text={formatCount(link.botClicks)} />
          {link.conversionTracking ? (
            <Detail.Metadata.Label title="Conversions" text={formatCount(link.conversions)} />
          ) : null}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Link title="Destination" target={link.url} text={link.url} />
          <Detail.Metadata.Label title="Created" text={new Date(link.createdAt).toLocaleString()} />
          {data?.summary.lastClickAt ? (
            <Detail.Metadata.Label title="Last Click" text={new Date(data.summary.lastClickAt).toLocaleString()} />
          ) : null}
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item text={link.status} />
          </Detail.Metadata.TagList>
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Full Analytics in Flyn" url={`${FLYN_ORIGIN}/links/${link.id}`} />
          <Action.CopyToClipboard title="Copy Short Link" content={link.shortUrl} />
          <Action
            title="Reload"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={revalidate}
          />
        </ActionPanel>
      }
    />
  );
}
