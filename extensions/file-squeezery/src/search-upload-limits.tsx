import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { listLimits } from "./api";

export default function SearchUploadLimits() {
  const { data = [], isLoading, error, revalidate } = useCachedPromise(listLimits);
  return (
    <List isLoading={isLoading} isShowingDetail={data.length > 0} searchBarPlaceholder="Search services">
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Load Upload Limits"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView icon={Icon.MagnifyingGlass} title="No Matching Service" />
      )}
      {data.map((p) => (
        <List.Item
          key={p.platform}
          title={p.platform}
          detail={
            <List.Item.Detail
              markdown={[
                `# ${p.platform}`,
                p.limits.map((limit) => `- ${limit}`).join("\n"),
                "---",
                `*Source: ${p.source}. Last checked ${p.last_checked}.*`,
              ].join("\n\n")}
            />
          }
          actions={
            <ActionPanel>
              {p.free_tools.map((url) => (
                <Action.OpenInBrowser
                  key={url}
                  title={url.includes("video") ? "Compress Video in Browser" : "Compress PDF in Browser"}
                  url={url}
                />
              ))}
              <Action.CopyToClipboard title="Copy Limits" content={`${p.platform}: ${p.limits.join("; ")}`} />
              {p.source.startsWith("https://") && <Action.OpenInBrowser title="Open Source" url={p.source} />}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
