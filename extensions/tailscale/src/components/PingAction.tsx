import { Action, Icon, List, showToast, Toast, useNavigation } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { pingPeer } from "../lib/tailscale";
import type { Device } from "../lib/types";
import ErrorEmptyView from "./ErrorEmptyView";

export default function PingAction({ device }: { device: Device }) {
  const { push } = useNavigation();
  const address = device.ipv4 ?? device.magicDNS;
  if (device.self || !address) return null;

  async function ping() {
    try {
      await pingWithToast(device, address);
    } catch (error) {
      push(<PingFailure device={device} address={address} initialError={error} />);
    }
  }

  return (
    <Action title="Ping" icon={Icon.Waveform} shortcut={{ modifiers: ["cmd", "shift"], key: "p" }} onAction={ping} />
  );
}

async function pingWithToast(device: Device, address: string): Promise<void> {
  const toast = await showToast({ style: Toast.Style.Animated, title: `Pinging ${device.name}` });
  try {
    const reply = await pingPeer(address);
    toast.style = Toast.Style.Success;
    toast.title = `Pong from ${device.name}`;
    toast.message = reply;
  } catch (error) {
    await toast.hide();
    throw error;
  }
}

function PingFailure({ device, address, initialError }: { device: Device; address: string; initialError: unknown }) {
  const [error, setError] = useState(initialError);
  const { pop } = useNavigation();
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  async function retry() {
    if (busy.current) return;
    busy.current = true;
    try {
      await pingWithToast(device, address);
      if (mounted.current) pop();
    } catch (retryError) {
      if (mounted.current) setError(retryError);
    } finally {
      busy.current = false;
    }
  }

  return (
    <List navigationTitle={`Ping ${device.name}`}>
      <ErrorEmptyView error={error} fallbackTitle={`Couldn’t ping ${device.name}`} onRetry={retry} />
    </List>
  );
}
