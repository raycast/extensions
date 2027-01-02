import { Action, ActionPanel, Icon, List, closeMainWindow } from "@raycast/api";
import { ErrorView } from "./error-view";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { act, ardia, call, faviconUrl, host, openArdia, Profile } from "./lib";

type Tab = { id: string; window: string; profile: string; url: string; title: string; customTitle: string | null };
type Hist = { id: string; url: string; title: string; visits: number; lastVisit: number };

export default function Command() {
  const [q, setQ] = useState("");
  const tabsQ = useCachedPromise(async () => {
    const [tabs, profiles] = await Promise.all([call<Tab[]>("tabs.list"), call<Profile[]>("profiles.list")]);
    return { tabs, profiles };
  });
  const hist = useCachedPromise(
    async (s: string) => (s ? (await call<{ items: Hist[] }>("history.search", { query: s, limit: 30 })).items : []),
    [q],
    { keepPreviousData: true },
  );
  const names = new Map((tabsQ.data?.profiles ?? []).map((p) => [p.id, p.name]));
  const needle = q.toLowerCase();
  const tabs = (tabsQ.data?.tabs ?? []).filter(
    (t) => !needle || `${t.customTitle ?? ""} ${t.title} ${t.url}`.toLowerCase().includes(needle),
  );
  const openUrls = new Set(tabs.map((t) => t.url));
  const history = (hist.data ?? []).filter((h) => !openUrls.has(h.url));

  if (tabsQ.error && !tabsQ.data)
    return (
      <List>
        <ErrorView error={tabsQ.error} retry={tabsQ.revalidate} />
      </List>
    );
  return (
    <List
      isLoading={tabsQ.isLoading || hist.isLoading}
      onSearchTextChange={setQ}
      throttle
      searchBarPlaceholder="Search open tabs and history"
    >
      <List.Section title="Open Tabs" subtitle={`${tabs.length}`}>
        {tabs.slice(0, 50).map((t) => (
          <List.Item
            key={t.id}
            icon={faviconUrl(t.url)}
            title={t.customTitle || t.title || t.url}
            subtitle={host(t.url)}
            accessories={[{ tag: names.get(t.profile) ?? t.profile }]}
            actions={
              <ActionPanel>
                <Action
                  title="Activate Tab"
                  icon={Icon.Eye}
                  onAction={() =>
                    act("Activate tab", async () => {
                      await call("windows.focus", { window: t.window });
                      await ardia(["tabs", "activate", t.id]);
                      await closeMainWindow();
                    })
                  }
                />
                <Action.CopyToClipboard title="Copy URL" content={t.url} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="History" subtitle={`${history.length}`}>
        {history.map((h) => (
          <List.Item
            key={h.id}
            icon={faviconUrl(h.url)}
            title={h.title || h.url}
            subtitle={host(h.url)}
            accessories={[{ date: new Date(h.lastVisit) }]}
            actions={
              <ActionPanel>
                <Action
                  title="Open in Ardia"
                  icon={Icon.Globe}
                  onAction={() =>
                    act("Open", async () => {
                      await ardia(["tabs", "open", h.url, "--activate"]);
                      await openArdia();
                      await closeMainWindow();
                    })
                  }
                />
                <Action.CopyToClipboard title="Copy URL" content={h.url} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
