import {
  Action,
  ActionPanel,
  Icon,
  LaunchProps,
  List,
  Toast,
  open,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from '@raycast/api';
import { showFailureToast, useCachedPromise, usePromise } from '@raycast/utils';
import fs from 'fs';
import { useState } from 'react';
import ServerSelector from './components/serverSelector';
import { fetchCurrentIPInfo, formatIPInfo } from './utils/fetchCurrentIP';
import { refreshMenuBar } from './utils/menuBar';
import { STATE_ICONS } from './utils/stateIcon';
import { MOZILLA_VPN_APP, describeState, vpn } from './utils/vpnCli';

type Context = { view?: 'main' | 'serverSelector' };

export default function Command({
  launchContext,
}: LaunchProps<{ launchContext?: Context }>) {
  const [showServers, setShowServers] = useState(
    launchContext?.view === 'serverSelector'
  );

  if (!fs.existsSync(MOZILLA_VPN_APP)) return <NotInstalled />;
  // Opened from the menu bar's "Change Server"
  if (showServers) {
    return <ServerSelector onServerChanged={() => setShowServers(false)} />;
  }
  return <Main />;
}

function NotInstalled() {
  return (
    <List>
      <List.EmptyView
        title="Mozilla VPN Is Not Installed"
        description="Press Enter to download it."
        icon={Icon.Download}
        actions={
          <ActionPanel>
            <Action.OpenInBrowser
              // eslint-disable-next-line @raycast/prefer-title-case
              title="Download Mozilla VPN"
              url="https://www.mozilla.org/en-US/products/vpn/download/"
            />
          </ActionPanel>
        }
      />
    </List>
  );
}

function Main() {
  const { pop } = useNavigation();
  const [isChanging, setIsChanging] = useState(false);
  const status = useCachedPromise(() => vpn.getStatus(), [], {
    keepPreviousData: true,
    failureToastOptions: { title: 'Could not read VPN status' },
  });
  const isActive = status.data?.isActive === true;
  const location = status.data
    ? `${status.data.serverCity}, ${status.data.serverCountry}`
    : 'Unknown';

  const ip = usePromise(
    // The arguments only tell the hook when to look the IP up again
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    async (_isActive: boolean, _location: string) => fetchCurrentIPInfo(),
    [isActive, location],
    {
      execute: !status.isLoading && !isChanging,
      onError: (error) => console.error('IP lookup failed:', error),
    }
  );

  async function refresh() {
    await Promise.all([status.revalidate(), ip.revalidate()]);
    await refreshMenuBar();
  }

  async function toggle() {
    if (isChanging) return;
    const activate = !isActive;
    setIsChanging(true);
    try {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: activate ? 'Connecting…' : 'Disconnecting…',
      });
      const next = await vpn.setActive(activate);
      toast.style = Toast.Style.Success;
      toast.title = next.isActive
        ? `Connected to ${next.serverCity}`
        : 'VPN disconnected';
    } catch (error) {
      await showFailureToast(error, {
        title: activate ? 'Could not connect' : 'Could not disconnect',
      });
    } finally {
      await status.revalidate();
      setIsChanging(false);
      await refreshMenuBar();
    }
  }

  const openApp = (
    <Action
      // eslint-disable-next-line @raycast/prefer-title-case
      title="Open Mozilla VPN App"
      icon={Icon.AppWindow}
      onAction={() => open(MOZILLA_VPN_APP)}
    />
  );
  const refreshAction = (
    <Action
      title="Refresh"
      icon={Icon.RotateClockwise}
      shortcut={{ modifiers: ['cmd'], key: 'r' }}
      onAction={refresh}
    />
  );
  const changeServer = (
    <Action.Push
      title="Change Server"
      icon={Icon.Globe}
      shortcut={{ modifiers: ['cmd'], key: 's' }}
      target={
        <ServerSelector
          onServerChanged={() => {
            pop();
            status.revalidate();
            ip.revalidate();
          }}
        />
      }
    />
  );

  if (status.error) {
    return (
      <List isLoading={status.isLoading}>
        <List.EmptyView
          title="Could Not Read VPN Status"
          description={status.error.message}
          icon={Icon.Warning}
          actions={
            <ActionPanel>
              {refreshAction}
              {openApp}
            </ActionPanel>
          }
        />
      </List>
    );
  }

  if (!status.data) return <List isLoading />;

  if (!status.data.isAuthenticated) {
    return (
      <List isLoading={status.isLoading}>
        <List.EmptyView
          title="Log in to Mozilla VPN"
          description="Press Enter to open the app, log in, then refresh."
          icon={Icon.Person}
          actions={
            <ActionPanel>
              {openApp}
              {refreshAction}
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const { kind, label } = describeState(status.data.state);

  return (
    <List isLoading={status.isLoading || ip.isLoading || isChanging}>
      <List.Section title="VPN">
        <List.Item
          title={isActive ? 'Disconnect VPN' : 'Connect VPN'}
          icon={STATE_ICONS[kind]}
          accessories={[{ text: label }]}
          actions={
            <ActionPanel>
              <Action
                // eslint-disable-next-line @raycast/prefer-title-case
                title={isActive ? 'Disconnect VPN' : 'Connect VPN'}
                icon={isActive ? Icon.Stop : Icon.Play}
                onAction={toggle}
              />
              {changeServer}
              {refreshAction}
              {openApp}
            </ActionPanel>
          }
        />
        <List.Item
          title="Change Server"
          icon={Icon.Globe}
          accessories={[{ text: location }]}
          actions={
            <ActionPanel>
              {changeServer}
              {refreshAction}
            </ActionPanel>
          }
        />
        <List.Item
          title="IP Address"
          icon={Icon.Network}
          accessories={[
            { text: ip.isLoading ? 'Loading…' : formatIPInfo(ip.data) },
          ]}
          actions={
            <ActionPanel>
              {ip.data && (
                <Action.CopyToClipboard
                  title="Copy IP Address"
                  content={ip.data.ip}
                />
              )}
              {refreshAction}
            </ActionPanel>
          }
        />
      </List.Section>

      <List.Section title="More">
        <List.Item
          title="Manage Mozilla Account"
          icon={Icon.Person}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser
                title="Open Mozilla Account"
                url="https://accounts.firefox.com/"
              />
            </ActionPanel>
          }
        />
        <List.Item
          title="Extension Settings"
          icon={Icon.Gear}
          actions={
            <ActionPanel>
              <Action
                title="Open Settings"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}
