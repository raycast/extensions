import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { api, dashboardLink } from "../lib/api";
import { severityColor } from "../lib/format";
import { useScoped } from "../lib/hooks";
import type { Site } from "../lib/types";
import { ListEmpty } from "./list-empty";
import { WordPressUpdates } from "./wordpress-updates";

export function Vulnerabilities({ site }: { site: Site }) {
  const { data, isLoading, error, revalidate } = useScoped(`vulnerabilities:${site.uuid}`, () =>
    api.vulnerabilities(site.uuid),
  );
  return (
    <List
      isLoading={isLoading}
      navigationTitle={`Vulnerabilities: ${site.name}`}
      searchBarPlaceholder="Filter vulnerabilities"
    >
      <ListEmpty error={error} isLoading={isLoading} title="No Known Vulnerabilities" icon={Icon.Shield} />
      {data?.items.map((item) => {
        const advisory = dashboardLink(item.advisory_url);
        return (
          <List.Item
            key={item.uuid}
            icon={{ source: Icon.Shield, tintColor: severityColor(item.severity) }}
            title={item.title}
            subtitle={item.slug}
            keywords={[item.slug, item.severity]}
            accessories={[
              ...(item.exploited ? [{ tag: { value: "Exploited", color: Color.Red } }] : []),
              { text: item.fixed_in ? `Fixed in ${item.fixed_in}` : "No fix yet" },
              { tag: { value: item.severity, color: severityColor(item.severity) } },
            ]}
            actions={
              <ActionPanel>
                {site.type === "wordpress" && (
                  <Action.Push
                    title="View WordPress Updates"
                    icon={Icon.ArrowUpCircle}
                    target={<WordPressUpdates site={site} />}
                  />
                )}
                {advisory && <Action.OpenInBrowser title="Open Advisory" url={advisory} />}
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
      })}
    </List>
  );
}
