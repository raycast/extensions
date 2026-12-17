import { Action, ActionPanel, Alert, Icon, List, confirmAlert } from "@raycast/api";
import { ErrorView } from "./error-view";
import { useCachedPromise } from "@raycast/utils";
import { act, ardia, call, faviconUrl, host, Profile } from "./lib";

type Tab = {
  id: string;
  profile: string;
  url: string;
  title: string;
  pinned: string | null;
  active: boolean;
  page: string;
};

const norm = (u: string) => u;

export default function Command() {
  const { data, error, isLoading, revalidate } = useCachedPromise(async () => {
    const [tabs, profiles] = await Promise.all([call<Tab[]>("tabs.list"), call<Profile[]>("profiles.list")]);
    return { tabs, profiles };
  });
  const tabs = data?.tabs ?? [];
  const closable = (t: Tab) => !t.pinned && !t.active;

  const byUrl = new Map<string, Tab[]>();
  for (const t of tabs)
    byUrl.set(norm(t.url) + "|" + t.profile, [...(byUrl.get(norm(t.url) + "|" + t.profile) ?? []), t]);
  const dups = [...byUrl.values()]
    .filter((g) => g.length > 1)
    .map((g) => {
      const keep = g.find((t) => t.pinned) ?? g.find((t) => t.active) ?? g[0];
      return { keep, extra: g.filter((t) => t !== keep && closable(t)) };
    })
    .filter((d) => d.extra.length > 0);
  const allDupIds = dups.flatMap((d) => d.extra.map((t) => t.id));

  const byHost = new Map<string, Tab[]>();
  for (const t of tabs.filter(closable)) byHost.set(host(t.url), [...(byHost.get(host(t.url)) ?? []), t]);
  const domains = [...byHost.entries()].filter(([, g]) => g.length > 1).sort((a, b) => b[1].length - a[1].length);

  const profileSleep = (data?.profiles ?? [])
    .map((p) => ({
      p,
      ids: tabs.filter((t) => t.profile === p.id && !t.active && t.page !== "asleep").map((t) => t.id),
    }))
    .filter((x) => x.ids.length > 0);

  const close = async (title: string, message: string, ids: string[]) => {
    if (await confirmAlert({ title, message, primaryAction: { title: "Close", style: Alert.ActionStyle.Destructive } }))
      act("Close tabs", () => ardia(["tabs", "close", ...ids]), revalidate);
  };

  if (error && !data)
    return (
      <List>
        <ErrorView error={error} retry={revalidate} />
      </List>
    );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Clean up tabs (pinned and active tabs are never closed)">
      <List.Section title="Duplicates" subtitle={`${allDupIds.length} extra tabs`}>
        {allDupIds.length > 0 && (
          <List.Item
            icon={Icon.CopyClipboard}
            title="Close All Duplicates"
            subtitle={`${allDupIds.length} tabs`}
            actions={
              <ActionPanel>
                <Action
                  title="Close Duplicates"
                  onAction={() =>
                    close("Close all duplicate tabs?", `${allDupIds.length} tabs will be closed.`, allDupIds)
                  }
                />
              </ActionPanel>
            }
          />
        )}
        {dups.map((d) => (
          <List.Item
            key={d.keep.id}
            icon={faviconUrl(d.keep.url)}
            title={d.keep.title || d.keep.url}
            subtitle={host(d.keep.url)}
            accessories={[{ text: `${d.extra.length} extra` }]}
            actions={
              <ActionPanel>
                <Action
                  title="Close Extra Copies"
                  onAction={() =>
                    close(
                      "Close duplicates?",
                      d.keep.title,
                      d.extra.map((t) => t.id),
                    )
                  }
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Tabs by Domain" subtitle="2 or more">
        {domains.map(([h, g]) => (
          <List.Item
            key={h}
            icon={faviconUrl("https://" + h)}
            title={h}
            accessories={[{ text: `${g.length} tabs` }]}
            actions={
              <ActionPanel>
                <Action
                  title={`Close ${g.length} Tabs`}
                  onAction={() =>
                    close(
                      `Close ${g.length} tabs of ${h}?`,
                      "Pinned and active tabs are kept.",
                      g.map((t) => t.id),
                    )
                  }
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Sleep Tabs by Profile">
        {profileSleep.map(({ p, ids }) => (
          <List.Item
            key={p.id}
            icon={Icon.Moon}
            title={p.name}
            accessories={[{ text: `${ids.length} awake` }]}
            actions={
              <ActionPanel>
                <Action
                  title="Put Tabs to Sleep"
                  onAction={() => act("Sleep tabs", () => ardia(["tabs", "sleep", ...ids]), revalidate)}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
