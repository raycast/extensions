import {
  Icon,
  Keyboard,
  LaunchType,
  MenuBarExtra,
  launchCommand,
  open,
  showHUD,
} from '@raycast/api';
import { useCachedPromise } from '@raycast/utils';
import { useState } from 'react';
import { fetchCurrentIPInfo, formatIPInfo } from './utils/fetchCurrentIP';
import { STATE_ICONS } from './utils/stateIcon';
import {
  MOZILLA_VPN_APP,
  describeLocation,
  describeState,
  vpn,
} from './utils/vpnCli';

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export default function Command() {
  const [isChanging, setIsChanging] = useState(false);

  // The cached status shows immediately while a fresh one loads
  const status = useCachedPromise(() => vpn.getStatus(), [], {
    keepPreviousData: true,
    onError: (error) => console.error('VPN status failed:', error),
  });
  const isActive = !status.error && status.data?.isActive === true;
  const location = status.data ? describeLocation(status.data) : 'Unknown';

  const ip = useCachedPromise(
    // The arguments only tell the hook when to look the IP up again
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    async (_location: string) => fetchCurrentIPInfo(),
    [location],
    {
      execute: isActive && !status.isLoading && !isChanging,
      onError: (error) => console.error('IP lookup failed:', error),
    }
  );

  const { kind, label } = status.error
    ? { kind: 'problem' as const, label: 'Status Unavailable' }
    : describeState(status.data?.state ?? 'unknown');
  const needsLogin = status.data?.isAuthenticated === false;

  async function toggle() {
    setIsChanging(true);
    try {
      // Check first: the menu may have been open for a while
      const current = await vpn.getStatus();
      const next = await vpn.setActive(!current.isActive);
      await showHUD(
        next.isActive
          ? `VPN connected to ${describeLocation(next)}`
          : 'VPN disconnected'
      );
    } catch (error) {
      await showHUD(`VPN change failed: ${errorText(error)}`);
    } finally {
      await status.revalidate();
      setIsChanging(false);
    }
  }

  async function openMainCommand(view: 'main' | 'serverSelector') {
    try {
      await launchCommand({
        name: 'index',
        type: LaunchType.UserInitiated,
        context: { view },
      });
    } catch (error) {
      await showHUD(`Could not open Mozilla VPN: ${errorText(error)}`);
    }
  }

  return (
    <MenuBarExtra
      icon={STATE_ICONS[kind]}
      tooltip={kind === 'on' ? `VPN: ${location}` : `VPN: ${label}`}
      isLoading={status.isLoading || ip.isLoading || isChanging}
    >
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title={label} icon={STATE_ICONS[kind]} />
        {status.data && !needsLogin && (
          <MenuBarExtra.Item
            title="Server"
            subtitle={location}
            icon={Icon.Globe}
          />
        )}
        {isActive && (
          <MenuBarExtra.Item
            title="IP Address"
            subtitle={
              ip.isLoading && !ip.data ? 'Loading…' : formatIPInfo(ip.data)
            }
            icon={Icon.Network}
          />
        )}
      </MenuBarExtra.Section>

      <MenuBarExtra.Section>
        {needsLogin ? (
          <MenuBarExtra.Item
            title="Log in to Mozilla VPN"
            icon={Icon.Person}
            onAction={() => open(MOZILLA_VPN_APP)}
          />
        ) : (
          <>
            <MenuBarExtra.Item
              title={isActive ? 'Disconnect VPN' : 'Connect VPN'}
              icon={isActive ? Icon.Stop : Icon.Play}
              shortcut={{ modifiers: ['cmd'], key: 't' }}
              onAction={toggle}
            />
            <MenuBarExtra.Item
              title="Change Server"
              icon={Icon.Globe}
              onAction={() => openMainCommand('serverSelector')}
            />
          </>
        )}
      </MenuBarExtra.Section>

      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Refresh Status"
          icon={Icon.RotateClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={async () => {
            await status.revalidate();
          }}
        />
        <MenuBarExtra.Item
          title="Open Main Extension"
          icon={Icon.Window}
          onAction={() => openMainCommand('main')}
        />
        <MenuBarExtra.Item
          title="Open Mozilla VPN App"
          icon={Icon.AppWindow}
          onAction={() => open(MOZILLA_VPN_APP)}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
