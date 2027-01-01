import {
  Action,
  ActionPanel,
  Icon,
  List,
  Toast,
  showToast,
} from '@raycast/api';
import { showFailureToast, useCachedPromise } from '@raycast/utils';
import { useState } from 'react';
import { refreshMenuBar } from '../utils/menuBar';
import { CityLocation, VpnStatus, vpn } from '../utils/vpnCli';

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
}

export default function ServerSelector({
  onServerChanged,
}: ServerSelectorProps) {
  const [isChanging, setIsChanging] = useState(false);
  const servers = useCachedPromise(() => vpn.getServers(), [], {
    keepPreviousData: true,
    failureToastOptions: { title: 'Could not load servers' },
  });

  async function selectCity(city: CityLocation, connect?: boolean) {
    if (isChanging) return;
    setIsChanging(true);
    try {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: `Switching to ${city.cityName}…`,
      });
      const status = await vpn.changeServer(city, connect);
      toast.style = Toast.Style.Success;
      toast.title = status.isActive
        ? `Connected to ${status.serverCity}`
        : `Server set to ${status.serverCity}`;
      onServerChanged(status);
    } catch (error) {
      await showFailureToast(error, { title: 'Could not change server' });
    } finally {
      setIsChanging(false);
      await refreshMenuBar();
    }
  }

  return (
    <List
      isLoading={servers.isLoading || isChanging}
      navigationTitle="Change VPN Server"
      searchBarPlaceholder="Search countries and cities…"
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
      {servers.data?.map((country) => (
        <List.Section key={country.countryCode} title={country.country}>
          {country.cities.map((city) => (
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
                <ActionPanel>
                  <Action
                    title="Select Server"
                    icon={Icon.Globe}
                    onAction={() => selectCity(city)}
                  />
                  <Action
                    title="Select and Connect"
                    icon={Icon.Play}
                    onAction={() => selectCity(city, true)}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
