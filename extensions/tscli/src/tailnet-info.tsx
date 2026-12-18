import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getTailnetSettings, listOrgTailnets, resolveActiveTailnet } from "./api/tscli";
import { SettingsForm } from "./components/AdminForms";
import { ErrorList } from "./components/ErrorList";
import { relTime } from "./lib/format";
import { Tailnet } from "./types";

/**
 * N9 (read) / N16 — Tailnet context dashboard. Requires org-level `tailnets:read`
 * for the cross-tailnet list (verified granted & effective); degrades to the
 * active-scope label when the org endpoint is unavailable (e.g. a narrower key).
 * Settings fields are shown as-is (verified minimal under current scopes:
 * only aclsExternallyManagedOn is populated).
 */
export default function TailnetInfo() {
  const { data, isLoading, error, revalidate } = usePromise(async () => {
    const [tailnets, settings, active] = await Promise.all([
      listOrgTailnets().catch(() => [] as Tailnet[]),
      getTailnetSettings().catch(() => ({})),
      resolveActiveTailnet(),
    ]);
    return { tailnets, settings, active };
  }, []);

  if (error) return <ErrorList error={error} onRetry={() => void revalidate()} originalTitle="Tailnet Info" />;

  const { tailnets = [], settings = {}, active } = data ?? {};
  const settingEntries = Object.entries(settings);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter tailnets and settings…">
      <List.Section title="Current scope">
        <List.Item
          title={active ?? "tscli default tailnet"}
          subtitle="Tailnet this extension operates on (Switch Tailnet to change)"
          icon={Icon.Network}
        />
      </List.Section>
      <List.Section title={`Organization tailnets · ${tailnets.length}`}>
        {tailnets.map((t) => (
          <List.Item
            key={t.id ?? t.name ?? t.displayName}
            title={t.displayName ?? t.name ?? t.id ?? "—"}
            subtitle={[t.id, t.createdAt ? `created ${relTime(t.createdAt)}` : ""].filter(Boolean).join(" · ")}
            icon={Icon.Globe}
            keywords={[t.name ?? "", t.orgId ?? ""]}
            actions={
              <ActionPanel>
                {t.id && <Action.CopyToClipboard title="Copy Tailnet ID" content={t.id} icon={Icon.Clipboard} />}
                <Action.OpenInBrowser
                  title="Open in Admin Console"
                  url="https://login.tailscale.com/admin/machines"
                  icon={Icon.Globe}
                />
              </ActionPanel>
            }
          />
        ))}
        {tailnets.length === 0 && (
          <List.Item
            title="Org tailnet list unavailable"
            subtitle="Needs org-level tailnets:read, or an org-scoped key"
            icon={Icon.Info}
          />
        )}
      </List.Section>
      <List.Section title={`Tailnet settings · ${settingEntries.length}`}>
        {settingEntries.map(([k, v]) => (
          <List.Item
            key={k}
            title={k}
            subtitle={String(v)}
            icon={Icon.Gear}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Value" content={String(v)} />
              </ActionPanel>
            }
          />
        ))}
        {settingEntries.length === 0 && (
          <List.Item
            title="No settings visible"
            subtitle="get settings returned empty for this credential scope"
            icon={Icon.Info}
          />
        )}
        <List.Item
          title="Edit settings…"
          icon={Icon.Pencil}
          keywords={["edit", "save", "approval", "settings"]}
          actions={
            <ActionPanel>
              <Action.Push
                title="Edit Settings"
                icon={Icon.Pencil}
                target={<SettingsForm current={settings} onSaved={() => void revalidate()} />}
              />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}
