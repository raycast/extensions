import { Action, ActionPanel, Color, Icon, Keyboard, List, Toast, showToast } from "@raycast/api";
import { useCachedPromise, useCachedState, withAccessToken } from "@raycast/utils";

import { CorsairSection } from "./components/actions";
import { AddItemForm } from "./components/item-actions";
import { RecordDetail } from "./components/RecordDetail";
import { appIcon, appName } from "./lib/apps";
import { completeItem, listItems, type Item, type ItemChild } from "./lib/corsair";
import { escapeMarkdown, fullDate, showError, toDate } from "./lib/format";
import { NeedsRepoError } from "./lib/mcp";
import { corsairAuth } from "./lib/oauth";
import { shortcut } from "./lib/shortcuts";
import { ErrorEmptyView } from "./components/ErrorView";

const recordId = (c: ItemChild) => (c.entityType && c.entityId ? `${c.app}:${c.entityType}:${c.entityId}` : undefined);

function childLabel(c: ItemChild) {
  return c.title?.trim() || c.quote?.trim() || c.line?.trim() || appName(c.app);
}

function itemMarkdown(item: Item) {
  const parts = [`## ${escapeMarkdown(item.title ?? "Untitled")}`];
  if (item.status?.text) parts.push(`> ${escapeMarkdown(item.status.text)}`);
  const context = (item.context ?? []).map((c) => c.text).filter((t) => t && t !== item.status?.text);
  if (context.length) parts.push("**Context**", context.map((t) => `- ${escapeMarkdown(t)}`).join("\n"));
  const linked = (item.children ?? []).filter((c) => c.quote || c.title || c.line);
  if (linked.length) {
    parts.push(
      "**Linked records**",
      linked
        .map((c) => {
          const head = `- **${appName(c.app)}**${c.title ? `: ${escapeMarkdown(c.title)}` : ""}`;
          return c.quote ? `${head}\n  > ${escapeMarkdown(c.quote)}` : head;
        })
        .join("\n"),
    );
  }
  return parts.join("\n\n");
}

function ItemDetail({ item }: { item: Item }) {
  return (
    <List.Item.Detail
      markdown={itemMarkdown(item)}
      metadata={
        <List.Item.Detail.Metadata>
          {item.needsYou && (
            <List.Item.Detail.Metadata.TagList title="Status">
              <List.Item.Detail.Metadata.TagList.Item text="Needs you" color={Color.Orange} />
            </List.Item.Detail.Metadata.TagList>
          )}
          {item.kind && (
            <List.Item.Detail.Metadata.Label title="Kind" text={item.kind === "review" ? "Review" : "Work"} />
          )}
          {(item.claimedBy || item.queuedFor) && (
            <List.Item.Detail.Metadata.Label
              title={item.claimedBy ? "Worked on by" : "Queued for"}
              text={item.claimedBy ?? item.queuedFor ?? ""}
              icon={Icon.Person}
            />
          )}
          {(item.apps ?? []).length > 0 && (
            <List.Item.Detail.Metadata.TagList title="Apps">
              {(item.apps ?? []).map((a) => (
                <List.Item.Detail.Metadata.TagList.Item key={a} text={appName(a)} icon={appIcon(a)} />
              ))}
            </List.Item.Detail.Metadata.TagList>
          )}
          {fullDate(item.latestAt) && <List.Item.Detail.Metadata.Label title="Latest" text={fullDate(item.latestAt)} />}
          {fullDate(item.createdAt) && (
            <List.Item.Detail.Metadata.Label title="Created" text={fullDate(item.createdAt)} />
          )}
          {item.resultUrl && (
            <List.Item.Detail.Metadata.Link title="Result" text={item.resultUrl} target={item.resultUrl} />
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

function MyItems() {
  const [showingDetail, setShowingDetail] = useCachedState("items-detail", true);
  const {
    data: items,
    isLoading,
    error,
    mutate,
    revalidate,
  } = useCachedPromise(listItems, [], {
    keepPreviousData: true,
    // A missing repo is explained in the view, so it needs no toast.
    onError: async (err) => {
      if (!(err instanceof NeedsRepoError)) await showError(err, "Couldn't load your items");
    },
  });

  async function markDone(item: Item) {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Marking as done" });
    try {
      await mutate(completeItem(item.id), {
        optimisticUpdate: (list) => (list ?? []).filter((i) => i.id !== item.id),
        shouldRevalidateAfter: true,
      });
      toast.style = Toast.Style.Success;
      toast.title = "Marked as done";
    } catch (err) {
      toast.hide();
      await showError(err, "Couldn't mark it done");
    }
  }

  // Items cached before the repo was needed aren't reachable any more, so they don't show.
  const needsRepo = error instanceof NeedsRepoError;
  const all = needsRepo ? [] : (items ?? []);
  const needsYou = all.filter((i) => i.needsYou);
  const rest = all.filter((i) => !i.needsYou);

  const row = (item: Item) => {
    const linked = (item.children ?? []).filter((c) => c.url || recordId(c));
    const first = linked[0];
    return (
      <List.Item
        key={item.id}
        id={item.id}
        icon={
          item.needsYou
            ? { source: Icon.ExclamationMark, tintColor: Color.Orange }
            : { source: item.claimedBy ? Icon.CircleProgress50 : Icon.Circle }
        }
        title={item.title ?? "Untitled"}
        subtitle={showingDetail ? undefined : (item.apps ?? []).map((a) => appName(a)).join(", ")}
        accessories={[
          ...(item.unread ? [{ icon: { source: Icon.Dot, tintColor: Color.Blue }, tooltip: "Unread" }] : []),
          ...(!showingDetail && item.claimedBy ? [{ tag: { value: item.claimedBy, color: Color.Purple } }] : []),
          { date: toDate(item.latestAt), tooltip: fullDate(item.latestAt) },
        ]}
        detail={<ItemDetail item={item} />}
        actions={
          <ActionPanel>
            {first && recordId(first) ? (
              <Action.Push
                title="Open Linked Record"
                icon={Icon.Eye}
                target={<RecordDetail id={recordId(first)!} title={childLabel(first)} url={first.url} />}
              />
            ) : first?.url ? (
              <Action.OpenInBrowser title={`Open in ${appName(first.app)}`} url={first.url} />
            ) : null}
            <Action
              title="Mark as Done"
              icon={Icon.CheckCircle}
              shortcut={shortcut(["cmd", "shift"], "d")}
              onAction={() => markDone(item)}
            />
            <Action
              title={showingDetail ? "Hide Details" : "Show Details"}
              icon={Icon.Sidebar}
              shortcut={shortcut(["cmd"], "d")}
              onAction={() => setShowingDetail((v) => !v)}
            />
            {linked.length > 1 && (
              <ActionPanel.Submenu title="Open Other Records…" icon={Icon.List}>
                {linked
                  .slice(1)
                  .map((c) =>
                    recordId(c) ? (
                      <Action.Push
                        key={c.id}
                        title={childLabel(c).slice(0, 80)}
                        icon={appIcon(c.app)}
                        target={<RecordDetail id={recordId(c)!} title={childLabel(c)} url={c.url} />}
                      />
                    ) : (
                      <Action.OpenInBrowser
                        key={c.id}
                        title={childLabel(c).slice(0, 80)}
                        icon={appIcon(c.app)}
                        url={c.url!}
                      />
                    ),
                  )}
              </ActionPanel.Submenu>
            )}
            <Action.Push
              title="Add Item"
              icon={Icon.Plus}
              shortcut={Keyboard.Shortcut.Common.New}
              target={<AddItemForm onCreated={revalidate} />}
            />
            <ActionPanel.Section>
              {item.resultUrl && <Action.OpenInBrowser title="Open Result" url={item.resultUrl} />}
              <Action.CopyToClipboard
                title="Copy Title"
                content={item.title ?? ""}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
              <Action.CopyToClipboard title="Copy Item ID" content={item.id} />
            </ActionPanel.Section>
            <CorsairSection onRefresh={revalidate} />
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showingDetail && all.length > 0}
      searchBarPlaceholder="Filter your items"
    >
      {error && (needsRepo || !items) ? (
        <ErrorEmptyView error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          icon={Icon.CheckCircle}
          title="Nothing needs doing"
          description="Add an item with Add Item, or ask your AI to add one through Corsair."
          actions={
            <ActionPanel>
              <Action.Push title="Add Item" icon={Icon.Plus} target={<AddItemForm onCreated={revalidate} />} />
              <CorsairSection onRefresh={revalidate} />
            </ActionPanel>
          }
        />
      )}
      <List.Section title="Needs You" subtitle={needsYou.length ? String(needsYou.length) : undefined}>
        {needsYou.map(row)}
      </List.Section>
      <List.Section
        title={needsYou.length ? "Everything Else" : "Open"}
        subtitle={rest.length ? String(rest.length) : undefined}
      >
        {rest.map(row)}
      </List.Section>
    </List>
  );
}

export default withAccessToken(corsairAuth)(MyItems);
