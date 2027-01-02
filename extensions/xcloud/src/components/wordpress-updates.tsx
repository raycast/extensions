import { Action, ActionPanel, Color, Icon, Keyboard, List, Toast } from "@raycast/api";
import { api } from "../lib/api";
import { confirm, withToast } from "../lib/feedback";
import { useScoped } from "../lib/hooks";
import { poll } from "../lib/poll";
import type { Site, UpdateItem } from "../lib/types";
import { ListEmpty } from "./list-empty";

type Kind = "plugin" | "theme" | "core";

/** Why an offered update cannot be started from here, or undefined when it can. */
function blockedReason(item: UpdateItem): string | undefined {
  if (item.licence_needed) return "Needs License";
  if (item.held_reason) return item.held_reason === "locked" ? "Locked" : "Ignored";
  return item.incompatibility_reason ? "Incompatible" : undefined;
}

const hasUpdate = (item: UpdateItem) =>
  Boolean(item.available_version) && item.available_version !== item.current_version;

export function WordPressUpdates({ site }: { site: Site }) {
  const { data, isLoading, error, revalidate } = useScoped(`updates:${site.uuid}`, () =>
    api.wordpressUpdates(site.uuid),
  );

  const update = async (kind: Kind, label: string, slugs?: string[]) => {
    if (!(await confirm(`Update ${label}?`, `This changes ${site.name} right away.`, "Update"))) return;
    await withToast({ loading: `Updating ${label}…`, failure: `Could not update ${label}` }, async () => {
      const { operation } = await api.updateWordPress(site.uuid, kind, slugs);
      const result = await poll(
        () => api.updateStatus(site.uuid, operation.uuid),
        (value) => value.status === "completed" || value.status === "failed",
      ).finally(revalidate);
      if (!result) return { title: "Update is still running", message: "Check the site's events for the result" };
      if (result.status === "failed") {
        return { title: `Could not update ${label}`, message: "See the site's events", style: Toast.Style.Failure };
      }
      return { title: `Updated ${label}` };
    });
  };

  const plugins = data?.plugins?.items?.filter(hasUpdate) ?? [];
  const themes = data?.themes?.items?.filter(hasUpdate) ?? [];
  const core = data?.core?.update_available ? data.core : undefined;

  const row = (kind: Kind, item: UpdateItem) => {
    const blocked = blockedReason(item);
    const name = item.name || item.slug;
    const all = kind === "plugin" ? plugins : themes;
    return (
      <List.Item
        key={`${kind}:${item.slug}`}
        icon={
          item.is_security_update
            ? { source: Icon.Shield, tintColor: Color.Red }
            : { source: Icon.ArrowUpCircle, tintColor: Color.Blue }
        }
        title={name}
        subtitle={`${item.current_version ?? "?"} → ${item.available_version}`}
        accessories={[
          ...(blocked ? [{ tag: blocked, tooltip: item.incompatibility_reason }] : []),
          ...(item.is_security_update ? [{ tag: { value: "Security", color: Color.Red } }] : []),
        ]}
        actions={
          <ActionPanel>
            {!blocked && (
              <Action
                title={`Update ${name}`}
                icon={Icon.ArrowUpCircle}
                onAction={() => update(kind, name, kind === "core" ? undefined : [item.slug])}
              />
            )}
            {kind !== "core" && all.some((other) => !blockedReason(other)) && (
              <Action
                title={kind === "plugin" ? "Update All Plugins" : "Update All Themes"}
                icon={Icon.Layers}
                onAction={() => update(kind, kind === "plugin" ? "all plugins" : "all themes")}
              />
            )}
            <Action.OpenInBrowser title="Open in xCloud" url={site.dashboard_url} />
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={revalidate}
            />
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List isLoading={isLoading} navigationTitle={`Updates: ${site.name}`} searchBarPlaceholder="Filter updates">
      <ListEmpty error={error} isLoading={isLoading} title="Everything Is Up to Date" icon={Icon.CheckCircle} />
      {core && (
        <List.Section title="WordPress">{row("core", { ...core, slug: "wordpress", name: "WordPress" })}</List.Section>
      )}
      <List.Section title="Plugins">{plugins.map((item) => row("plugin", item))}</List.Section>
      <List.Section title="Themes">{themes.map((item) => row("theme", item))}</List.Section>
    </List>
  );
}
