import { MenuBarExtra, Icon, Clipboard, showHUD, openExtensionPreferences } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import {
  summarizeAdapters,
  selectMenuAdapter,
  chooseMenuDisplay,
  getInterfaceMenuItems,
  menuAddressOptions,
  type MenuAddressName,
} from "./ip";
import { usePublicIps } from "./use-public-ips";
import { PUBLIC_IP_FAILURE_MESSAGE, publicRefreshFeedback } from "./public-ip";

async function copyIp(label: string, ip: string | undefined) {
  if (!ip) return showHUD("Not available");
  await Clipboard.copy(ip);
  await showHUD(`Copied ${label}: ${ip}`);
}

function withAdapter(name: string, adapterName: string | undefined) {
  return name.startsWith("Local") && adapterName ? `${name} · ${adapterName}` : name;
}

export default function Command() {
  const [selectedMenubarOption, setMenubarOption] = useCachedState<MenuAddressName | null>("menubarOption", null);
  const [selectedLocalAdapter, setLocalAdapter] = useCachedState<string | null>("localAdapter", null);
  const allAdapters = summarizeAdapters();
  const activeAdapter = selectMenuAdapter(allAdapters, selectedLocalAdapter);
  const physicalAdapters = allAdapters.filter(
    (adapter) => !adapter.internal && !adapter.virtual && (adapter.ipv4 || adapter.ipv6),
  );
  const pickerAdapters = activeAdapter?.virtual ? [...physicalAdapters, activeAdapter] : physicalAdapters;
  const publicIps = usePublicIps();
  const { isLoading, refresh } = publicIps;
  const options = menuAddressOptions(
    { address: publicIps.ipv4, status: publicIps.ipv4Status },
    { address: publicIps.ipv6, status: publicIps.ipv6Status },
    activeAdapter,
  );
  // Keep potentially stale data confined to the title: copy actions always use current results.
  const displayOptions = options.map((option) => ({
    ...option,
    ip:
      option.name === "Public IPv4"
        ? publicIps.menuIPv4
        : option.name === "Public IPv6"
          ? publicIps.menuIPv6
          : option.ip,
  }));
  const active = chooseMenuDisplay(displayOptions, selectedMenubarOption) ?? displayOptions[0];
  const activeLoading =
    active.name === "Public IPv4"
      ? publicIps.ipv4Loading
      : active.name === "Public IPv6"
        ? publicIps.ipv6Loading
        : false;
  const [reportedRefresh, setReportedRefresh] = useState(0);
  const reportingRefresh = useRef(0);
  const { manualRefreshId, ipv4, ipv6, ipv4Status, ipv6Status } = publicIps;
  const feedbackPending = manualRefreshId !== undefined && manualRefreshId !== reportedRefresh;
  const manualRefreshing = feedbackPending && isLoading;
  useEffect(() => {
    if (!manualRefreshId || isLoading || !feedbackPending || reportingRefresh.current === manualRefreshId) return;
    reportingRefresh.current = manualRefreshId;
    const feedback = publicRefreshFeedback(
      active.name,
      { address: ipv4, status: ipv4Status },
      { address: ipv6, status: ipv6Status },
    );
    void showHUD(feedback.message)
      .catch(() => undefined)
      .finally(() => setReportedRefresh(manualRefreshId));
  }, [manualRefreshId, isLoading, feedbackPending, active.name, ipv4, ipv6, ipv4Status, ipv6Status]);
  const menuTitle = active.ip ?? (activeLoading ? "Loading…" : "—");
  const menuTooltip = `${withAdapter(active.name, activeAdapter?.name)}${manualRefreshing ? " · Refreshing public IP…" : activeLoading ? " · Loading…" : active.ip ? "" : ` · ${active.status}`}`;

  return (
    <MenuBarExtra title={menuTitle} tooltip={menuTooltip} isLoading={isLoading || feedbackPending}>
      <MenuBarExtra.Section title="Addresses · click to copy">
        {options.map((option) => {
          const label = withAdapter(option.name, activeAdapter?.name);
          const publicFailure = option.name.startsWith("Public") && !option.ip && publicIps.lookupFailed;
          return (
            <MenuBarExtra.Item
              key={option.name}
              title={label}
              subtitle={option.ip ?? option.status}
              icon={option.name.startsWith("Local") ? Icon.Network : Icon.Globe}
              tooltip={
                publicFailure
                  ? PUBLIC_IP_FAILURE_MESSAGE
                  : option.status === "Link-local only"
                    ? "Link-local addresses are listed in Advanced"
                    : undefined
              }
              onAction={
                option.ip ? () => copyIp(label, option.ip) : publicFailure ? openExtensionPreferences : undefined
              }
            />
          );
        })}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title={manualRefreshing ? "Refreshing Public IP…" : "Refresh Public IP"}
          icon={Icon.ArrowClockwise}
          onAction={feedbackPending ? undefined : refresh}
        />
        <MenuBarExtra.Submenu title={`Show in Menu Bar · ${active.name}`} icon={Icon.Cog}>
          {options.map((option) => (
            <MenuBarExtra.Item
              key={option.name}
              title={option.name}
              subtitle={!option.ip ? option.status : undefined}
              icon={option.name === (selectedMenubarOption ?? active.name) ? Icon.CheckCircle : Icon.Circle}
              onAction={() => setMenubarOption(option.name)}
            />
          ))}
        </MenuBarExtra.Submenu>
        <MenuBarExtra.Submenu
          title={`Network Adapter${activeAdapter ? ` · ${activeAdapter.name}` : ""}`}
          icon={Icon.Plug}
        >
          {pickerAdapters.length ? (
            pickerAdapters.map((adapter) => (
              <MenuBarExtra.Item
                key={adapter.name}
                title={adapter.name}
                icon={adapter.name === activeAdapter?.name ? Icon.CheckCircle : Icon.Circle}
                onAction={() => setLocalAdapter(adapter.name)}
              />
            ))
          ) : (
            <MenuBarExtra.Item title="No physical adapter available" />
          )}
        </MenuBarExtra.Submenu>
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Submenu title="Advanced" icon={Icon.Gear}>
          <MenuBarExtra.Item title="Extension Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
          <MenuBarExtra.Submenu title="All Network Interfaces" icon={Icon.Plug}>
            {getInterfaceMenuItems(allAdapters).map((item) => (
              <MenuBarExtra.Item
                key={item.title}
                title={item.title}
                onAction={() => copyIp(item.label, item.address)}
              />
            ))}
          </MenuBarExtra.Submenu>
          <MenuBarExtra.Submenu title="Select Any Usable Adapter" icon={Icon.Network}>
            {allAdapters
              .filter((adapter) => adapter.ipv4 || adapter.ipv6)
              .map((adapter) => (
                <MenuBarExtra.Item
                  key={adapter.name}
                  title={adapter.name}
                  icon={adapter.name === activeAdapter?.name ? Icon.CheckCircle : Icon.Circle}
                  onAction={() => setLocalAdapter(adapter.name)}
                />
              ))}
          </MenuBarExtra.Submenu>
        </MenuBarExtra.Submenu>
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
