import {
  Action,
  ActionPanel,
  Icon,
  List,
  Toast,
  showToast,
  useNavigation,
} from '@raycast/api';
import { showFailureToast, useCachedPromise } from '@raycast/utils';
import { useState } from 'react';
import { refreshMenuBar } from '../utils/menuBar';
import {
  CityLocation,
  VpnStatus,
  describeLocation,
  findCity,
  vpn,
} from '../utils/vpnCli';

// Emoji flags, so browsing servers makes no third-party requests
const flag = (countryCode: string) =>
  /^[a-z]{2}$/i.test(countryCode)
    ? countryCode
        .toUpperCase()
        .replace(/[A-Z]/g, (c) =>
          String.fromCodePoint(0x1f1a5 + c.charCodeAt(0))
        )
    : Icon.Globe;

interface ServerSelectorProps {
  onServerChanged: (status: VpnStatus) => void;
  /** Set when picking the multi-hop entry city for this exit city. */
  exit?: CityLocation;
}

export default function ServerSelector({
  onServerChanged,
  exit,
}: ServerSelectorProps) {
  const { pop } = useNavigation();
  const [isChanging, setIsChanging] = useState(false);
  const status = useCachedPromise(() => vpn.getStatus(), [], {
    keepPreviousData: true,
    onError: (error) => console.error('VPN status failed:', error),
  });
  const servers = useCachedPromise(() => vpn.getServers(), [], {
    keepPreviousData: true,
    failureToastOptions: { title: 'Could not load servers' },
  });

  async function selectCity(
    city: CityLocation,
    options?: Parameters<typeof vpn.changeServer>[1]
  ) {
    if (isChanging) return;
    setIsChanging(true);
    try {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: options?.entry
          ? `Switching to ${city.cityName} via ${options.entry.cityName}…`
          : `Switching to ${city.cityName}…`,
      });
      const next = await vpn.changeServer(city, options);
      toast.style = Toast.Style.Success;
      toast.title = next.isActive
        ? `Connected to ${describeLocation(next)}`
        : `Server set to ${describeLocation(next)}`;
      onServerChanged(next);
    } catch (error) {
      await showFailureToast(error, { title: 'Could not change server' });
    } finally {
      setIsChanging(false);
      await refreshMenuBar();
    }
  }

  const multiHop = !exit && status.data?.entry ? status.data : undefined;
  const multiHopExit =
    multiHop &&
    findCity(
      servers.data ?? [],
      multiHop.serverCountryCode,
      multiHop.serverCity
    );

  return (
    <List
      isLoading={servers.isLoading || isChanging}
      navigationTitle={
        exit ? `Connect to ${exit.cityName} Via…` : 'Change VPN Server'
      }
      searchBarPlaceholder={
        exit
          ? 'Search for the city to enter the VPN through…'
          : 'Search countries and cities…'
      }
    >
      <List.EmptyView
        title={
          servers.error ? 'Could Not Load Servers' : 'No Matching Locations'
        }
        description={servers.error?.message}
        icon={servers.error ? Icon.Warning : Icon.Globe}
        actions={
          <ActionPanel>
            <Action
              title="Reload Servers"
              icon={Icon.RotateClockwise}
              onAction={servers.revalidate}
            />
          </ActionPanel>
        }
      />
      {multiHop && multiHopExit && (
        <List.Section title="Multi-Hop">
          <List.Item
            title="Turn Off Multi-Hop"
            icon={Icon.ArrowRight}
            accessories={[{ text: describeLocation(multiHop) }]}
            actions={
              <ActionPanel>
                <Action
                  // eslint-disable-next-line @raycast/prefer-title-case
                  title="Turn Off Multi-Hop"
                  icon={Icon.ArrowRight}
                  onAction={() => selectCity(multiHopExit, { entry: null })}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      {servers.data?.map((country) => (
        <List.Section key={country.countryCode} title={country.country}>
          {country.cities
            .filter(
              (city) =>
                city.cityName !== exit?.cityName ||
                city.cityCode !== exit.cityCode
            )
            .map((city) => (
              <List.Item
                key={city.cityCode}
                title={city.cityName}
                keywords={[country.country, country.countryCode]}
                icon={flag(country.countryCode)}
                accessories={[
                  {
                    text: `${city.servers.length} ${city.servers.length === 1 ? 'server' : 'servers'}`,
                  },
                ]}
                actions={
                  exit ? (
                    <ActionPanel>
                      <Action
                        title={`Connect Via ${city.cityName}`}
                        icon={Icon.Play}
                        onAction={() =>
                          selectCity(exit, { connect: true, entry: city })
                        }
                      />
                    </ActionPanel>
                  ) : (
                    <ActionPanel>
                      <Action
                        title="Select Server"
                        icon={Icon.Globe}
                        onAction={() => selectCity(city)}
                      />
                      <Action
                        title="Select and Connect"
                        icon={Icon.Play}
                        onAction={() => selectCity(city, { connect: true })}
                      />
                      <Action.Push
                        title="Connect Via Another City…"
                        icon={Icon.Switch}
                        shortcut={{ modifiers: ['cmd'], key: 'm' }}
                        target={
                          <ServerSelector
                            exit={city}
                            onServerChanged={(next) => {
                              pop();
                              onServerChanged(next);
                            }}
                          />
                        }
                      />
                    </ActionPanel>
                  )
                }
              />
            ))}
        </List.Section>
      ))}
    </List>
  );
}
