import { Action, ActionPanel, getPreferenceValues, Icon, Keyboard, List } from "@raycast/api";
import type { ReactNode } from "react";
import AccessControl, { accessControlPage } from "./access-control";
import { opensPage } from "./components";
import DhcpServer, { dhcpPage } from "./dhcp-server";
import { prefetch, useRouterData, type Page } from "./lib/data";
import { routerAddress } from "./lib/session";
import { PANEL_MENU, type MenuEntry, type MenuGroup } from "./lib/settings-spec";
import PortForwarding, { portForwardingPage } from "./port-forwarding";
import RouterStatus, { statusPage } from "./router-status";
import { InlineSettings, SettingsPage, settingsPageLoader, settingsSpec } from "./settings-page";
import Vpn, { vpnPage } from "./vpn";

type PageEntry = Extract<MenuEntry, { kind: "page" }>;

function entryTarget(entry: PageEntry): ReactNode {
  switch (entry.page) {
    case "status":
      return <RouterStatus />;
    case "dhcp":
      return <DhcpServer />;
    case "access-control":
      return <AccessControl />;
    case "port-forwarding":
      return <PortForwarding />;
    case "vpn":
      return <Vpn />;
  }
}

const PAGE_LOADERS: Record<PageEntry["page"], Page<unknown> | undefined> = {
  status: statusPage as Page<unknown>,
  dhcp: dhcpPage as Page<unknown>,
  "access-control": accessControlPage as Page<unknown>,
  "port-forwarding": portForwardingPage as Page<unknown>,
  vpn: vpnPage as Page<unknown>,
};

function loaderOf(entry: MenuEntry): Page<unknown> | undefined {
  if (entry.kind === "spec") return settingsPageLoader(entry.id);
  if (entry.kind === "page") return PAGE_LOADERS[entry.page];
  return undefined;
}

function loadersOf(groups: MenuGroup[]) {
  return groups
    .flatMap((group) => group.entries)
    .map(loaderOf)
    .filter((p): p is Page<unknown> => Boolean(p));
}

function entryItem(entry: MenuEntry, group: string) {
  if (entry.kind === "spec") {
    const spec = settingsSpec(entry.id);
    if (!spec) return null;
    return (
      <List.Item
        key={spec.id}
        title={spec.title}
        icon={spec.icon}
        keywords={[group, spec.description]}
        accessories={[{ icon: Icon.Info, tooltip: spec.description }, opensPage]}
        actions={
          <ActionPanel>
            <Action.Push title={`Open ${spec.title}`} icon={Icon.ArrowRight} target={<SettingsPage spec={spec} />} />
            <Action.OpenInBrowser
              title="Open Web Interface"
              url={routerAddress()}
              shortcut={Keyboard.Shortcut.Common.Open}
            />
          </ActionPanel>
        }
      />
    );
  }
  if (entry.kind === "web") {
    return (
      <List.Item
        key={entry.title}
        title={entry.title}
        icon={entry.icon}
        keywords={[group, entry.description]}
        accessories={[
          { icon: Icon.Info, tooltip: entry.description },
          { icon: Icon.Globe, tooltip: "Opens the router's web interface" },
        ]}
        actions={
          <ActionPanel>
            <Action.OpenInBrowser title="Open Web Interface" url={routerAddress()} />
          </ActionPanel>
        }
      />
    );
  }
  return (
    <List.Item
      key={entry.title}
      title={entry.title}
      icon={entry.icon}
      keywords={[group, entry.description]}
      accessories={[{ icon: Icon.Info, tooltip: entry.description }, opensPage]}
      actions={
        <ActionPanel>
          <Action.Push title={`Open ${entry.title}`} icon={Icon.ArrowRight} target={entryTarget(entry)} />
          <Action.OpenInBrowser
            title="Open Web Interface"
            url={routerAddress()}
            shortcut={Keyboard.Shortcut.Common.Open}
          />
        </ActionPanel>
      }
    />
  );
}

/** A menu shown expanded: its settings pages inline with their values, other pages as rows that open them. */
function ExpandedGroup({ group }: { group: MenuGroup }) {
  const rows = group.entries.filter((e) => e.kind !== "spec" && !(e.kind === "page" && e.page === "status"));
  return (
    <>
      {group.entries.map((entry) => {
        if (entry.kind === "page" && entry.page === "status") return <RouterStatus key="status" inline />;
        if (entry.kind !== "spec") return null;
        const spec = settingsSpec(entry.id);
        return spec ? <InlineSettings key={spec.id} spec={spec} menu={group.title} /> : null;
      })}
      {rows.length > 0 && (
        <List.Section title={`${group.title} › More`}>{rows.map((e) => entryItem(e, group.title))}</List.Section>
      )}
    </>
  );
}

/** The preference that expands a menu on the Admin Panel, e.g. "expandNetwork" for Network. */
export function expandPreference(title: string) {
  return `expand${title.replace(/[^A-Za-z0-9]/g, "")}`;
}

/**
 * The router's web interface on one page: every menu of its Advanced tab as a section, with the menu's
 * pages in the same order and with the same names. Menus picked in the preferences show expanded.
 * `only` shows just one menu, expanded — for the commands that open a menu directly.
 */
export function AdminPanel({ only }: { only?: string }) {
  const preferences: Record<string, unknown> = getPreferenceValues<Preferences>();
  const groups = only ? PANEL_MENU.filter((g) => g.title === only) : PANEL_MENU;
  const expanded = (group: MenuGroup) => Boolean(only) || preferences[expandPreference(group.title)] === true;
  // Opening the panel loads every page in the background, one at a time, so each opens with data.
  useRouterData(
    { key: `admin-panel-${only ?? "all"}`, load: async () => true },
    { silent: true, onData: () => void prefetch(loadersOf(groups)) },
  );
  return (
    <List navigationTitle={only} searchBarPlaceholder={only ? `Search ${only}` : "Search router settings"}>
      {groups.map((group) =>
        expanded(group) ? (
          <ExpandedGroup key={group.title} group={group} />
        ) : (
          <List.Section key={group.title} title={group.title}>
            {group.entries.map((entry) => entryItem(entry, group.title))}
          </List.Section>
        ),
      )}
    </List>
  );
}

export default function Command() {
  return <AdminPanel />;
}
