import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { fetchIpDetails } from "./public-ip";

const fields = {
  ip: "IP Address",
  network: "Network",
  version: "IP Version",
  city: "City",
  region: "Region",
  region_code: "Region Code",
  country_name: "Country",
  country_code: "Country Code",
  postal: "Postal Code",
  in_eu: "European Union",
  latitude: "Latitude",
  longitude: "Longitude",
  timezone: "Time Zone",
  utc_offset: "UTC Offset",
  country_calling_code: "Calling Code",
  currency: "Currency",
  languages: "Languages",
  country_area: "Country Area",
  country_population: "Population",
  asn: "ASN",
  org: "Org",
};

export default function LookUp({ ip }: { ip: string }) {
  const { data, isLoading, error, revalidate } = usePromise((address: string) => fetchIpDetails(address), [ip], {
    failureToastOptions: { title: "Couldn't get IP details" },
  });
  const refresh = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={() => revalidate()}
    />
  );

  return (
    <List isLoading={isLoading} navigationTitle={`IP Lookup · ${ip}`} searchBarPlaceholder="Filter IP details">
      {!isLoading && (error || !data) ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't Get IP Details"
          description={error?.message ?? "IP details from ipapi.co are unavailable. Try again later."}
          actions={<ActionPanel>{refresh}</ActionPanel>}
        />
      ) : null}
      {Object.entries(fields).map(([key, label]) => {
        const value = data?.[key];
        if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") return null;
        if (value === "") return null;
        const text = String(value);
        return (
          <List.Item
            key={key}
            title={label}
            accessories={[{ text }]}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title={`Copy ${label}`} content={text} />
                {refresh}
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
