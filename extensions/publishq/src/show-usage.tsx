import type { ResourceUsage } from "@publishq/sdk";
import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { getProgressIcon, useCachedPromise } from "@raycast/utils";
import { ApiKeyRequired } from "./components/api-key-required";
import { ListLoadError } from "./components/load-error";
import { ClientProps, withApiKey } from "./components/with-api-key";
import { APP_URL, PublishQApiError, unwrap } from "./lib/api";
import { platformLabel } from "./lib/posts";
import { formatStorage, formatUsage, usageFraction } from "./lib/stats";
import { platformIcon } from "./lib/ui";

const BILLING_URL = `${APP_URL}/app/settings`;

function UsageItem({ title, icon, usage }: { title: string; icon: List.Item.Props["icon"]; usage: ResourceUsage }) {
  return (
    <List.Item
      title={title}
      icon={icon}
      accessories={[{ text: formatUsage(usage) }, { icon: getProgressIcon(usageFraction(usage)) }]}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Plan in PublishQ" url={BILLING_URL} />
        </ActionPanel>
      }
    />
  );
}

function formatDay(value: string) {
  return new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" });
}

function ShowUsage({ client }: ClientProps) {
  const { data, isLoading, error, revalidate } = useCachedPromise(async () => unwrap(client.usage.get()), [], {
    failureToastOptions: { title: "Could not load your usage" },
  });

  if (error instanceof PublishQApiError && error.isAuthError) {
    return <ApiKeyRequired reason={error.message} />;
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search usage">
      {error && !data && <ListLoadError title="Could not load your usage" error={error} onRetry={revalidate} />}
      {data && (
        <>
          <List.Section
            title={`${data.plan.charAt(0)}${data.plan.slice(1).toLowerCase()} plan`}
            subtitle={`${formatDay(data.cycle.start)} to ${formatDay(data.cycle.end)}`}
          >
            <UsageItem title="Posts This Cycle" icon={Icon.Upload} usage={data.posts} />
            <UsageItem title="Drafts" icon={Icon.Pencil} usage={data.drafts} />
            <UsageItem title="Social Accounts" icon={Icon.Person} usage={data.socialAccounts} />
            <UsageItem title="Workspaces" icon={Icon.AppWindowGrid2x2} usage={data.workspaces} />
            <UsageItem title="Team Members" icon={Icon.TwoPeople} usage={data.teamMembers} />
            <List.Item
              title="Storage"
              icon={Icon.HardDrive}
              accessories={[{ text: formatStorage(data.storage.usedBytes, data.storage.limitBytes) }]}
            />
            {data.tiktokActiveAccounts && (
              <UsageItem
                title={`Active TikTok Accounts (${data.tiktokActiveAccounts.windowHours}h)`}
                icon={platformIcon("TIKTOK")}
                usage={data.tiktokActiveAccounts}
              />
            )}
          </List.Section>
          {data.platforms.length > 0 && (
            <List.Section title="Posts Today, per Platform">
              {data.platforms.map((item) => (
                <UsageItem
                  key={`${item.platform}-${item.accountId ?? "all"}`}
                  title={platformLabel(item.platform)}
                  icon={platformIcon(item.platform)}
                  usage={item.daily}
                />
              ))}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}

export default withApiKey(ShowUsage);
