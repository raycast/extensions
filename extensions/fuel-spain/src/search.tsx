import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  getPreferenceValues,
  openExtensionPreferences,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { getData } from "./data";
import { Calculator } from "./calculator";
import {
  euro,
  fuels,
  resolveFuel,
  mapsUrl,
  normalize,
  number,
  rank,
  type Fuel,
} from "./core";
export default function Command() {
  const prefs = getPreferenceValues<Preferences>();
  const [fuel, setFuel] = useState<Fuel>(resolveFuel(prefs.fuel));
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"price" | "distance">("price");
  const [detail, setDetail] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const { data, isLoading, error } = usePromise(
    (n: number) => getData(n > 0),
    [refresh],
  );
  const result = useMemo(() => {
    if (!data) return;
    try {
      return { ranked: rank(data.data, prefs, fuel) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }, [
    data,
    prefs.municipality,
    prefs.province,
    prefs.radius,
    prefs.coordinates,
    fuel,
  ]);
  const all = result?.ranked?.stations || [];
  const visible = all
    .filter((s) =>
      normalize(
        `${s.name} ${s.address} ${s.municipality} ${s.province}`,
      ).includes(normalize(query)),
    )
    .sort((a, b) =>
      sort === "distance"
        ? a.distance - b.distance || a.price - b.price
        : a.price - b.price || a.distance - b.distance,
    );
  const liters = number(prefs.liters) > 0 ? number(prefs.liters) : 40;
  const actions = (
    <ActionPanel>
      <Action
        title="Refresh Prices"
        icon={Icon.ArrowClockwise}
        onAction={() => setRefresh((n) => n + 1)}
      />
      <Action
        title="Configure Fuel Spain"
        icon={Icon.Gear}
        onAction={openExtensionPreferences}
      />
    </ActionPanel>
  );
  return (
    <List
      isLoading={isLoading}
      isShowingDetail={detail}
      searchBarPlaceholder="Search fuel station, address, or municipality"
      searchText={query}
      onSearchTextChange={setQuery}
      filtering={false}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Fuel Type"
          value={fuel}
          onChange={(v) => setFuel(v as Fuel)}
        >
          {Object.entries(fuels).map(([k, v]) => (
            <List.Dropdown.Item key={k} value={k} title={v[0]} />
          ))}
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title={
          error || result?.error
            ? "Unable to Load Prices"
            : isLoading
              ? "Loading prices…"
              : "No Fuel Stations"
        }
        description={
          error?.message ||
          result?.error ||
          "Try another search, fuel type, or radius."
        }
        actions={actions}
      />
      <List.Section
        title={`${data?.stale ? "Offline · cached data · " : ""}${result?.ranked?.origin || prefs.municipality} · ${prefs.radius || "5"} km`}
        subtitle={`${visible.length > 200 ? `200 of ${visible.length}` : visible.length} stations · ${data?.data.date || ""}`}
      >
        {visible.slice(0, 200).map((s) => (
          <List.Item
            key={s.id}
            icon={Icon.Pin}
            title={s.name}
            subtitle={s.municipality}
            accessories={[
              { text: `${s.distance.toFixed(1).replace(".", ",")} km` },
              {
                text: {
                  value: `${euro(s.price, 3)}/L`,
                  color: s.price === all[0]?.price ? Color.Green : undefined,
                },
              },
            ]}
            detail={
              <List.Item.Detail
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label
                      title="Price per Liter"
                      text={`${euro(s.price, 3)}/L`}
                    />
                    <List.Item.Detail.Metadata.Label
                      title={`Cost for ${liters} L`}
                      text={euro(s.price * liters)}
                    />
                    <List.Item.Detail.Metadata.Label
                      title="Address"
                      text={s.address}
                    />
                    <List.Item.Detail.Metadata.Label
                      title="Municipality"
                      text={`${s.municipality}, ${s.province}`}
                    />
                    <List.Item.Detail.Metadata.Label
                      title="Straight-Line Distance"
                      text={`${s.distance.toFixed(1)} km`}
                    />
                    <List.Item.Detail.Metadata.Label
                      title="Reported Opening Hours"
                      text={s.schedule || "Not provided"}
                    />
                    <List.Item.Detail.Metadata.Label
                      title="Ministry Data"
                      text={`${data?.data.date || ""}${data?.stale ? " (cached; offline)" : ""}`}
                    />
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <Action.OpenInBrowser
                  title="Get Directions in Maps"
                  url={mapsUrl(s)}
                />

                <Action.Push
                  title="Calculate Savings"
                  icon={Icon.Calculator}
                  target={<Calculator target={s.price} />}
                />
                <Action.CopyToClipboard
                  title="Copy Price"
                  content={`${euro(s.price, 3)}/L`}
                />
                <Action
                  title={detail ? "Hide Details" : "Show Details"}
                  icon={Icon.Sidebar}
                  onAction={() => setDetail((v) => !v)}
                />
                <Action
                  title={
                    sort === "price" ? "Sort by Distance" : "Sort by Price"
                  }
                  icon={Icon.ArrowDown}
                  onAction={() =>
                    setSort((v) => (v === "price" ? "distance" : "price"))
                  }
                />
                <Action
                  title="Refresh Prices"
                  icon={Icon.ArrowClockwise}
                  onAction={() => setRefresh((n) => n + 1)}
                />
                <Action
                  title="Configure Fuel Spain"
                  icon={Icon.Gear}
                  onAction={openExtensionPreferences}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
