import { Action, ActionPanel, Icon, List, closeMainWindow } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { ClosedEntry, ClosedItem, closedEntries, reopen } from "./closed";
import { ErrorView } from "./error-view";
import { act, call, faviconUrl, host, openArdia, Profile } from "./lib";

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

function describe(item: ClosedItem) {
  switch (item.kind) {
    case "tab":
      return { icon: faviconUrl(item.url), title: item.title || item.url, subtitle: host(item.url) };
    case "group":
      return { icon: Icon.Folder, title: item.name || "Unnamed Group", subtitle: count(item.tabs, "tab") };
    case "window":
      return {
        icon: Icon.Window,
        title: "Window",
        subtitle: [count(item.tabs, "tab"), item.groups ? count(item.groups, "group") : ""].filter(Boolean).join(", "),
      };
  }
}

export default function Command() {
  const { data, error, isLoading, revalidate } = useCachedPromise(async () => {
    const [entries, profiles] = await Promise.all([closedEntries(), call<Profile[]>("profiles.list")]);
    return { entries, profiles };
  });
  const names = new Map((data?.profiles ?? []).map((p) => [p.id, p.name]));

  const restore = (entry: ClosedEntry) =>
    act(
      "Reopen",
      async () => {
        await reopen(entry);
        await openArdia();
        await closeMainWindow();
      },
      revalidate,
    );

  if (error && !data)
    return (
      <List>
        <ErrorView error={error} retry={revalidate} />
      </List>
    );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search recently closed tabs, groups and windows">
      <List.EmptyView icon={Icon.Clock} title="Nothing Closed Recently" />
      {(data?.entries ?? []).map((entry) => {
        const { item } = entry;
        return (
          <List.Item
            key={item.id}
            {...describe(item)}
            keywords={[item.kind, ...(item.kind === "tab" ? [item.url] : [])]}
            accessories={[
              ...(names.size > 1 ? [{ tag: names.get(item.profile) ?? item.profile }] : []),
              { date: new Date(item.closedAt) },
            ]}
            actions={
              <ActionPanel>
                <Action title="Reopen" icon={Icon.RotateAntiClockwise} onAction={() => restore(entry)} />
                {item.kind === "tab" && <Action.CopyToClipboard title="Copy URL" content={item.url} />}
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
