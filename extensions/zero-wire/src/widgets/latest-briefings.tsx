import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, showToast, Toast, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { isFollowing, isUnread, selectBriefings, type Briefing, type Database } from "../lib/model";
import { service } from "../lib/runtime";

function priority(b: Briefing, db: Database): number {
  return db.bookmarks[b.id] && isUnread(b, db) ? 0 : isFollowing(b, db) ? 1 : 2;
}
function shortDate(value: string | null): string | undefined {
  if (!value) return undefined;
  return new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: /^\d{4}-\d{2}-\d{2}$/.test(value) ? "UTC" : undefined,
  });
}
function summarize(db: Database) {
  return {
    error: db.sync.error,
    briefings: selectBriefings(db, "", "all")
      .map((b) => ({ b, priority: priority(b, db) }))
      .sort((a, b) => a.priority - b.priority)
      .slice(0, 12)
      .map(({ b, priority }) => ({
        id: b.id,
        url: b.url,
        title: b.title,
        attention: b.category === "attention",
        cves: b.cves.length > 1 ? `${b.cves[0]} +${b.cves.length - 1}` : b.cves[0],
        date: shortDate(b.lastChecked),
        priority,
      })),
  };
}

export default function LatestBriefings() {
  const { data, isLoading, error, revalidate } = useCachedPromise(async () => summarize(await service.sync()));
  const briefings = data?.briefings ?? [];
  const failure = error?.message ?? data?.error;
  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Search Security Briefings"
            icon={Icon.MagnifyingGlass}
            onAction={() => launchCommand({ name: "zero-wire", type: LaunchType.UserInitiated })}
          />
          <Action
            title="Reload"
            icon={Icon.ArrowClockwise}
            onAction={async () => {
              const db = await service.sync(true);
              revalidate();
              if (db.sync.error)
                await showToast({ style: Toast.Style.Failure, title: "Source unavailable", message: db.sync.error });
            }}
          />
        </ActionPanel>
      }
    >
      {briefings.map((b) => (
        <Widget.List.Item
          key={b.id}
          id={b.id}
          title={b.title}
          subtitle={b.cves}
          icon={{
            source: b.attention ? Icon.Shield : Icon.Document,
            tintColor: b.attention ? Color.Orange : Color.SecondaryText,
          }}
          accessories={[
            ...(b.priority === 0
              ? [{ icon: { source: Icon.Bookmark, tintColor: Color.Blue }, tooltip: "Saved, unread revision" }]
              : b.priority === 1
                ? [{ icon: Icon.Tag, tooltip: "Followed technology" }]
                : []),
            ...(b.date ? [{ text: b.date, tooltip: "Source last checked, not publication time" }] : []),
          ]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Original Briefing" url={b.url} />
            </ActionPanel>
          }
        />
      ))}
      <Widget.EmptyState
        title={failure ? "Zero Wire is unavailable" : "No briefings"}
        subtitle={failure ?? "Reload to retrieve Cloudflare's source briefings"}
      />
    </Widget.List>
  );
}
