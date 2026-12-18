import { Action, ActionPanel, Color, Icon, List, useNavigation } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { CityBikesNetwork, getNetworks } from "../api";

const countryNames = new Intl.DisplayNames(["en"], { type: "region" });

function countryName(code: string | undefined): string | undefined {
  if (!code) return undefined;
  try {
    return countryNames.of(code.toUpperCase());
  } catch {
    return code;
  }
}

/** The flag emoji of a two-letter country code. */
function countryFlag(code: string | undefined): string | undefined {
  if (!code || !/^[a-z]{2}$/i.test(code)) return undefined;
  return String.fromCodePoint(...[...code.toUpperCase()].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));
}

export function networkName(network: CityBikesNetwork): string {
  return network.name?.trim() || network.id;
}

interface NetworkPickerProps {
  current?: CityBikesNetwork;
  onSelect: (network: CityBikesNetwork) => Promise<void>;
  onClear: () => Promise<void>;
}

export function NetworkPicker({ current, onSelect, onClear }: NetworkPickerProps) {
  const { pop } = useNavigation();
  const { data, error, isLoading, revalidate } = useCachedPromise(getNetworks, [], {
    failureToastOptions: { title: "Could not load networks" },
  });
  const networks = (data ?? []).filter((network) => network.id !== current?.id);

  const networkItem = (network: CityBikesNetwork, isCurrent: boolean) => {
    const { city, country } = network.location ?? {};
    const region = countryName(country);
    return (
      <List.Item
        key={network.id}
        id={network.id}
        icon={countryFlag(country) ?? Icon.Globe}
        title={city || networkName(network)}
        subtitle={city ? networkName(network) : undefined}
        keywords={[networkName(network), network.id, region, country].filter((word) => word !== undefined)}
        accessories={[
          ...(region ? [{ text: region }] : []),
          ...(isCurrent
            ? [{ icon: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: "Current network" }]
            : []),
        ]}
        actions={
          <ActionPanel>
            <Action
              title="Use This Network"
              icon={Icon.CheckCircle}
              onAction={async () => {
                await onSelect(network);
                pop();
              }}
            />
            {isCurrent && (
              <Action
                title="Clear Network"
                icon={Icon.XMarkCircle}
                onAction={async () => {
                  await onClear();
                  pop();
                }}
              />
            )}
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List
      isLoading={isLoading}
      navigationTitle="Change Network"
      searchBarPlaceholder="Search by city, network or country"
      filtering={{ keepSectionOrder: true }}
    >
      {error && !data ? (
        <List.EmptyView
          icon={{ source: Icon.WifiDisabled, tintColor: Color.Red }}
          title="Could Not Load Networks"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : null}
      {current && <List.Section title="Current">{networkItem(current, true)}</List.Section>}
      <List.Section
        title="Networks from CityBikes"
        subtitle={networks.length > 0 ? String(networks.length) : undefined}
      >
        {networks.map((network) => networkItem(network, false))}
      </List.Section>
    </List>
  );
}
