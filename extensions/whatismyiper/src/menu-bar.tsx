import {
  Clipboard,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  open,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { links, myIp } from "./api";
import { asLabel, flag, place } from "./format";
import { Family, IpRecord } from "./types";

async function tryFamily(family: Family): Promise<IpRecord | null> {
  try {
    const record = await myIp(family);
    return record.version === family ? record : null; // An IPv6 request that arrived over IPv4 is not IPv6.
  } catch {
    return null;
  }
}

async function both(): Promise<{ v4: IpRecord | null; v6: IpRecord | null }> {
  const [v4, v6] = await Promise.all([tryFamily(4), tryFamily(6)]);
  if (!v4 && !v6) throw new Error("whatismyiper.com could not be reached.");
  return { v4, v6 };
}

async function showDetails() {
  try {
    await launchCommand({ name: "my-ip", type: LaunchType.UserInitiated });
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open My IP Address",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

async function copy(ip: string) {
  await Clipboard.copy(ip);
  await showHUD(`Copied ${ip}`);
}

export default function Command() {
  const { showAddress } = getPreferenceValues<Preferences.MenuBar>();
  const { data, isLoading, error } = useCachedPromise(both, []);
  const main = data?.v4 ?? data?.v6 ?? null;
  const where = main ? place(main.location) : null;
  const title = showAddress && main ? main.ip : undefined;

  return (
    <MenuBarExtra
      icon={Icon.Globe}
      title={title}
      tooltip={main ? `Public IP: ${main.ip}` : "Public IP address"}
      isLoading={isLoading}
    >
      {error && !data ? <MenuBarExtra.Item title="Could not reach whatismyiper.com" /> : null}
      <MenuBarExtra.Section title="Click to Copy">
        {data?.v4 ? (
          <MenuBarExtra.Item
            title={data.v4.ip}
            subtitle="IPv4"
            icon={Icon.Clipboard}
            onAction={() => copy(data.v4!.ip)}
          />
        ) : null}
        {data?.v6 ? (
          <MenuBarExtra.Item
            title={data.v6.ip}
            subtitle="IPv6"
            icon={Icon.Clipboard}
            onAction={() => copy(data.v6!.ip)}
          />
        ) : null}
        {data && !data.v6 ? <MenuBarExtra.Item title="IPv6 unavailable" subtitle="IPv6" /> : null}
      </MenuBarExtra.Section>
      {main ? (
        <MenuBarExtra.Section>
          {where ? (
            <MenuBarExtra.Item title={`${flag(main.location?.country_code)} ${where}`.trim()} icon={Icon.Pin} />
          ) : null}
          {main.network ? (
            <MenuBarExtra.Item title={asLabel(main.network.asn, main.network.as_name) ?? ""} icon={Icon.Network} />
          ) : null}
        </MenuBarExtra.Section>
      ) : null}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Show Details" icon={Icon.Sidebar} onAction={showDetails} />
        {main ? (
          <MenuBarExtra.Item title="Open in WhatIsMyIPer" icon={Icon.Globe} onAction={() => open(links.ip(main.ip))} />
        ) : null}
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
