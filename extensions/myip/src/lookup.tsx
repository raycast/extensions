import { Action, ActionPanel, Icon, Keyboard, List, LocalStorage } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef } from "react";
import { IP_DETAILS_SOURCE, IP_DETAILS_SOURCE_URL, ipDetailSections, readIpDetails } from "./public-ip";

const storage = {
  get: (key: string) => LocalStorage.getItem<string>(key),
  set: (key: string, value: string) => LocalStorage.setItem(key, value),
};

export default function LookUp({ ip }: { ip: string }) {
  const forceNext = useRef(false);
  const { data, isLoading, error, revalidate } = usePromise(
    (address: string) => {
      const force = forceNext.current;
      forceNext.current = false;
      return readIpDetails(address, { storage, force });
    },
    [ip],
    { failureToastOptions: { title: "Couldn't get IP details" } },
  );
  const refresh = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={() => {
        forceNext.current = true;
        void revalidate();
      }}
    />
  );
  const sections = data ? ipDetailSections(data) : [];

  return (
    <List isLoading={isLoading} navigationTitle={`IP Lookup · ${ip}`} searchBarPlaceholder="Filter IP details">
      {!isLoading && (error || !data) ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't Get IP Details"
          description={error?.message ?? "IP details from ipwho.is are unavailable. Try again later."}
          actions={<ActionPanel>{refresh}</ActionPanel>}
        />
      ) : null}
      {sections.map((section) => (
        <List.Section
          key={section.title}
          title={section.title === "Location" ? "Location · approximate" : section.title}
        >
          {section.items.map((item) => (
            <List.Item
              key={item.key}
              title={item.label}
              accessories={[{ text: item.value }]}
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard title={`Copy ${item.label}`} content={item.value} />
                  {refresh}
                  <Action.OpenInBrowser title="Open Data Source" url={IP_DETAILS_SOURCE_URL} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
      {data ? (
        <List.Section title="Source">
          <List.Item
            title={IP_DETAILS_SOURCE}
            subtitle="IP-based location estimate"
            icon={Icon.Globe}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Data Source" url={IP_DETAILS_SOURCE_URL} />
                {refresh}
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}
    </List>
  );
}
