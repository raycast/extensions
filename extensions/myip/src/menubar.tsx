import { MenuBarExtra, Icon, Clipboard, showHUD, openExtensionPreferences } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { summarizeAdapters, selectMenuAdapter, chooseMenuDisplay } from "./ip";
import { usePublicIps } from "./use-public-ips";
import { PROVIDER_CHOICES, providerLabel } from "./provider-selection";

type OptionName = "Public IPv4" | "Public IPv6" | "Local IPv4" | "Local IPv6";
type MenubarOption = { name: OptionName; ip?: string };

async function copyIp(label: string, ip: string | undefined) {
  if (!ip) return showHUD("Not available");
  await Clipboard.copy(ip);
  await showHUD(`Copied ${label}: ${ip}`);
}

function withAdapter(name: string, adapterName: string | undefined) {
  return name.startsWith("Local") && adapterName ? `${name} · ${adapterName}` : name;
}

export default function Command() {
  const [selectedMenubarOption, setMenubarOption] = useCachedState<OptionName | null>("menubarOption", null);
  const [selectedLocalAdapter, setLocalAdapter] = useCachedState<string | null>("localAdapter", null);
  const allAdapters = summarizeAdapters();
  const activeAdapter = selectMenuAdapter(allAdapters, selectedLocalAdapter);
  const physicalAdapters = allAdapters.filter(
    (adapter) => !adapter.internal && !adapter.virtual && (adapter.ipv4 || adapter.ipv6),
  );
  const pickerAdapters = activeAdapter?.virtual ? [...physicalAdapters, activeAdapter] : physicalAdapters;
  const publicIps = usePublicIps();
  const { isLoading, refresh } = publicIps;
  const options: MenubarOption[] = [
    { name: "Public IPv4", ip: publicIps.ipv4 },
    { name: "Public IPv6", ip: publicIps.ipv6 },
    { name: "Local IPv4", ip: activeAdapter?.ipv4 },
    { name: "Local IPv6", ip: activeAdapter?.ipv6 },
  ];
  const available = options.filter((option) => option.ip);
  const active = chooseMenuDisplay(options, selectedMenubarOption) ?? options[0];
  const menuTitle = active.ip ?? (isLoading ? "Loading…" : "—");
  const menuTooltip = withAdapter(active.name, activeAdapter?.name);
  const provider =
    publicIps.providerChoice === "auto"
      ? `Auto (${publicIps.provider})`
      : publicIps.provider === "ipw"
        ? "IPW (Retired)"
        : publicIps.provider;
  const connection = publicIps.directConnection ? "Direct" : "Default";

  return (
    <MenuBarExtra title={menuTitle} tooltip={menuTooltip} isLoading={isLoading}>
      <MenuBarExtra.Section title="Addresses · click to copy">
        {available.map((option) => {
          const label = withAdapter(option.name, activeAdapter?.name);
          return (
            <MenuBarExtra.Item
              key={option.name}
              title={label}
              subtitle={option.ip}
              icon={option.name.startsWith("Local") ? Icon.Network : Icon.Globe}
              onAction={() => copyIp(label, option.ip)}
            />
          );
        })}
        {!publicIps.ipv4 && !publicIps.ipv6 ? (
          <MenuBarExtra.Item
            title="Public IP"
            subtitle={isLoading ? "Fetching…" : publicIps.ipv4Status}
            icon={Icon.Globe}
          />
        ) : null}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Submenu title={`Provider · ${provider}`} icon={Icon.Globe}>
          {PROVIDER_CHOICES.map((choice) => (
            <MenuBarExtra.Item
              key={choice.value}
              title={choice.value === "auto" ? providerLabel(choice.value, publicIps.region) : choice.title}
              icon={choice.value === publicIps.providerChoice ? Icon.CheckCircle : Icon.Circle}
              onAction={async () => {
                await publicIps.selectProvider(choice.value);
                if (choice.value === "custom" && !publicIps.customConfigured) await openExtensionPreferences();
              }}
            />
          ))}
          <MenuBarExtra.Item title="Configure Custom Endpoint" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </MenuBarExtra.Submenu>
        <MenuBarExtra.Submenu title={`Connection · ${connection}`} icon={Icon.Network}>
          <MenuBarExtra.Item
            title="Default (Respect Proxy)"
            icon={!publicIps.directConnection ? Icon.CheckCircle : Icon.Circle}
            onAction={() => publicIps.setDirect(false)}
          />
          <MenuBarExtra.Item
            title="Direct (Bypass HTTP/SOCKS Proxy)"
            icon={publicIps.directConnection ? Icon.CheckCircle : Icon.Circle}
            onAction={() => publicIps.setDirect(true)}
          />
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
        <MenuBarExtra.Item title="Refresh Public IP" icon={Icon.ArrowClockwise} onAction={refresh} />
        <MenuBarExtra.Submenu title={`Show in Menu Bar · ${active.name}`} icon={Icon.Cog}>
          {(available.length ? available : options).map((option) => (
            <MenuBarExtra.Item
              key={option.name}
              title={option.name}
              icon={option.name === (selectedMenubarOption ?? active.name) ? Icon.CheckCircle : Icon.Circle}
              onAction={() => setMenubarOption(option.name)}
            />
          ))}
        </MenuBarExtra.Submenu>
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Submenu title="Advanced" icon={Icon.Gear}>
          <MenuBarExtra.Item title="Public IPv4 status" subtitle={publicIps.ipv4Status} />
          <MenuBarExtra.Item title="Public IPv6 status" subtitle={publicIps.ipv6Status} />
          <MenuBarExtra.Submenu title="All Network Interfaces" icon={Icon.Plug}>
            {allAdapters.flatMap((adapter) =>
              adapter.addresses.map((entry, i) => (
                <MenuBarExtra.Item
                  key={`${adapter.name}-${i}`}
                  title={`${adapter.name} · ${entry.family}${adapter.virtual ? " (Virtual)" : ""}`}
                  subtitle={entry.address}
                  onAction={() => copyIp(`${adapter.name} ${entry.family}`, entry.address)}
                />
              )),
            )}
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
