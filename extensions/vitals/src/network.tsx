import { Action, ActionPanel, Color, Icon, List, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { tint } from "./lib/look";
import { VitalsError } from "./lib/components";
import { Network } from "./lib/types";
import { openVitals, vitals } from "./lib/vitals";

export default function NetworkCommand() {
  const [asksPublic, setAsksPublic] = useState(false);
  // The "Asking ipquery.io…" toast, settled when the answer comes: the address, or why there is none.
  const asking = useRef<Toast | null>(null);
  const { data, isLoading, error, revalidate } = usePromise(
    (withPublic: boolean) => vitals<Network>(withPublic ? ["network", "--public"] : ["network"]),
    [asksPublic],
    {
      onData: (answer) => {
        const toast = asking.current;
        if (!toast) return;
        asking.current = null;
        if (answer.public_ip_address) {
          toast.style = Toast.Style.Success;
          toast.title = "Public IP address found";
          toast.message = answer.public_ip_address;
        } else {
          toast.style = Toast.Style.Failure;
          toast.title = "No public IP address";
          toast.message = answer.public_ip_address_note;
        }
      },
      onError: (failure) => {
        const toast = asking.current;
        if (!toast) return;
        asking.current = null;
        toast.style = Toast.Style.Failure;
        toast.title = "Couldn't ask ipquery.io";
        toast.message = failure.message;
      },
    },
  );
  if (error && !data) {
    return (
      <List>
        <VitalsError error={error} onRetry={revalidate} />
      </List>
    );
  }
  const showPublic = (
    <Action
      title="Show Public IP Address"
      icon={Icon.Globe}
      shortcut={{ modifiers: ["cmd", "shift"], key: "i" }}
      onAction={async () => {
        asking.current = await showToast({ style: Toast.Style.Animated, title: "Asking ipquery.io…" });
        // Asked once already and it found nothing: ask again.
        if (asksPublic) revalidate();
        else setAsksPublic(true);
      }}
    />
  );
  const row = (title: string, value: string | undefined, icon: Icon, subtitle?: string) =>
    value ? (
      <List.Item
        key={title}
        title={title}
        subtitle={subtitle}
        icon={{ source: icon, tintColor: tint("network") }}
        accessories={[{ text: { value, color: Color.PrimaryText } }]}
        actions={
          <ActionPanel>
            <Action.CopyToClipboard title={`Copy ${title}`} content={value} />
            <Action.Paste title={`Paste ${title}`} content={value} />
            {!asksPublic && showPublic}
            <Action title="Open Network in Vitals" icon={Icon.AppWindow} onAction={() => openVitals("network")} />
          </ActionPanel>
        }
      />
    ) : null;
  const others = (data?.connections ?? []).filter((c) => !c.primary);
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter addresses">
      {data && !data.ip_address && !data.connections?.length && (
        <List.EmptyView
          icon={Icon.WifiDisabled}
          title="Not connected"
          description="This Mac isn't connected to a network."
        />
      )}
      <List.Section title={data?.connection ?? "Connection"}>
        {row("IP Address", data?.ip_address, Icon.Network)}
        {row("IPv6 Address", data?.ipv6_address, Icon.Network)}
        {row(
          "MAC Address",
          data?.mac_address,
          Icon.Fingerprint,
          data?.connection === "Wi-Fi" ? "private address for this network" : undefined,
        )}
        {row("Router", data?.router, Icon.Wifi)}
        {row("DNS", data?.dns_servers?.join(", "), Icon.List)}
      </List.Section>
      <List.Section title="On the internet">
        {data?.public_ip_address ? (
          row("Public IP Address", data.public_ip_address, Icon.Globe, "from ipquery.io")
        ) : (
          <List.Item
            title="Public IP Address"
            subtitle={data?.public_ip_address_note ?? "Asked of ipquery.io only when you choose to"}
            icon={{ source: Icon.Globe, tintColor: Color.SecondaryText }}
            actions={<ActionPanel>{showPublic}</ActionPanel>}
          />
        )}
      </List.Section>
      {others.length > 0 && (
        <List.Section title="Other connections">
          {others.map((connection) => {
            const address = connection.ipv4[0] ?? connection.ipv6[0];
            return (
              <List.Item
                key={connection.interface}
                title={connection.name ?? connection.interface}
                subtitle={connection.interface}
                icon={Icon.Link}
                accessories={[{ text: address }]}
                actions={
                  address ? (
                    <ActionPanel>
                      <Action.CopyToClipboard title="Copy IP Address" content={address} />
                    </ActionPanel>
                  ) : undefined
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
