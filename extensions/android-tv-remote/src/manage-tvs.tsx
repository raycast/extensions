import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Form,
  Icon,
  List,
  Toast,
  confirmAlert,
  environment,
  open,
  showToast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  UnifiedDeviceRecord,
  getActiveTvId,
  listPairedTvs,
  removePairedTv,
  setActiveTv,
  upsertPairedTv,
} from "./core/device-registry";
import {
  DiscoveredTvCandidate,
  discoverAndroidTvs,
  isLocalNetworkPermissionError,
  probeManualTvIp,
} from "./core/discovery";
import { connectResilientRemote } from "./core/router";
import { lookupArpLanMac, normalizeMacAddress, orchestrateTvWake } from "./core/wake-engine";
import { PinChecksumError, getOrCreateClientCertificate } from "./protocols/remote-v2/cert-gen";
import { AtvPairingSession } from "./protocols/remote-v2/pairing-client";

const LOCAL_NETWORK_SETTINGS_URL = "x-apple.systempreferences:com.apple.preference.security?Privacy_LocalNetwork";

function PinPairingForm(props: {
  candidate: DiscoveredTvCandidate;
  customName?: string;
  manualMac?: string;
  onPaired: () => void;
}) {
  const { pop } = useNavigation();
  const [pin, setPin] = useState("");
  const [tvName, setTvName] = useState(props.customName || props.candidate.name);
  const [pinError, setPinError] = useState<string | undefined>();
  const [startingPrompt, setStartingPrompt] = useState(true);
  const [promptError, setPromptError] = useState<string | undefined>();
  const sessionRef = useRef<AtvPairingSession | null>(null);

  const triggerTvPinOverlay = useCallback(async () => {
    setStartingPrompt(true);
    setPromptError(undefined);
    sessionRef.current?.close();

    const clientCert = getOrCreateClientCertificate(environment.supportPath);
    const session = new AtvPairingSession(
      props.candidate.ip,
      props.candidate.pairingPort,
      clientCert,
      "Raycast Remote"
    );
    sessionRef.current = session;

    try {
      const info = await session.startPinPrompt(8000);
      if (!props.customName && info.serverName && tvName.startsWith("Android TV (")) {
        setTvName(info.serverName);
      }
      await showToast({
        style: Toast.Style.Animated,
        title: "6-character PIN displayed on TV",
        message: `Enter the code shown on ${props.candidate.name}`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setPromptError(msg);
      await showToast({ style: Toast.Style.Failure, title: "Could not start pairing", message: msg });
    } finally {
      setStartingPrompt(false);
    }
  }, [props.candidate.ip, props.candidate.name, props.candidate.pairingPort, props.customName, tvName]);

  useEffect(() => {
    triggerTvPinOverlay();
    return () => {
      sessionRef.current?.close();
    };
  }, []);

  async function handleSubmit() {
    if (!sessionRef.current) {
      await triggerTvPinOverlay();
      return;
    }

    setPinError(undefined);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Verifying PIN with TV…" });
    try {
      const res = await sessionRef.current.confirmPin(pin, 8000);
      const arpMac = (await lookupArpLanMac(props.candidate.ip)) ?? normalizeMacAddress(props.manualMac ?? "");
      const id = props.candidate.btMac ? `bt:${props.candidate.btMac}` : `cert:${res.serverCertSha256.slice(0, 16)}`;

      const record: UnifiedDeviceRecord = {
        id,
        name: tvName.trim() || res.serverName || props.candidate.name,
        model: props.candidate.model,
        btMac: props.candidate.btMac,
        lanMac: arpMac,
        castUuid: props.candidate.castUuid,
        remoteServerCertSha256: res.serverCertSha256,
        paired: true,
        endpoints: {
          ip: props.candidate.ip,
          remotePort: props.candidate.remotePort,
          pairingPort: props.candidate.pairingPort,
          castPort: props.candidate.castPort,
        },
        lastSeenAt: Date.now(),
      };

      await upsertPairedTv(record, true);
      toast.style = Toast.Style.Success;
      toast.title = `Paired ${record.name}`;
      toast.message = "Ready for instant control";
      props.onPaired();
      pop();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.style = Toast.Style.Failure;
      toast.title = "Pairing failed";
      toast.message = msg;
      setPinError(msg);

      // PinChecksumError is caught locally BEFORE touching the socket so the TV's PIN stays valid!
      if (!(err instanceof PinChecksumError)) {
        await triggerTvPinOverlay();
      }
    }
  }

  return (
    <Form
      isLoading={startingPrompt}
      navigationTitle={`Pair ${props.candidate.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Confirm 6-Character PIN" icon={Icon.CheckCircle} onSubmit={handleSubmit} />
          <Action
            title="Request Fresh PIN on TV"
            icon={Icon.RotateAntiClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={triggerTvPinOverlay}
          />
          <Action
            title="Open macOS Local Network Settings"
            icon={Icon.Gear}
            onAction={() => open(LOCAL_NETWORK_SETTINGS_URL)}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        title="TV Pairing Code"
        text={
          promptError
            ? `Connection error: ${promptError}`
            : `Look at your TV (${props.candidate.ip}) and enter the 6-character hexadecimal code (0–9, A–F) shown on screen.`
        }
      />
      <Form.TextField
        id="pin"
        title="6-Character TV PIN"
        placeholder="e.g. A1B2C3"
        value={pin}
        error={pinError}
        autoFocus
        onChange={(v) => {
          setPin(v.toUpperCase());
          if (pinError) setPinError(undefined);
        }}
      />
      <Form.TextField id="tvName" title="Display Name" value={tvName} onChange={setTvName} />
    </Form>
  );
}

function ManualIpForm(props: { onPaired: () => void }) {
  const { push } = useNavigation();
  const [ip, setIp] = useState("");
  const [name, setName] = useState("");
  const [mac, setMac] = useState("");
  const [remotePort, setRemotePort] = useState("6466");
  const [loading, setLoading] = useState(false);

  async function handleProbe() {
    setLoading(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: `Probing ${ip}…` });
    try {
      const portNum = parseInt(remotePort, 10) || 6466;
      const candidate = await probeManualTvIp(ip, portNum, 8009);
      toast.style = Toast.Style.Success;
      toast.title = "Found Android TV";
      push(
        <PinPairingForm
          candidate={candidate}
          customName={name.trim() || undefined}
          manualMac={mac.trim() || undefined}
          onPaired={props.onPaired}
        />
      );
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "TV Unreachable";
      toast.message = err instanceof Error ? err.message : String(err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Form
      isLoading={loading}
      navigationTitle="Add TV by IP Address"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Connect & Request Pairing PIN" icon={Icon.Plug} onSubmit={handleProbe} />
          <Action
            title="Open macOS Local Network Settings"
            icon={Icon.Gear}
            onAction={() => open(LOCAL_NETWORK_SETTINGS_URL)}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        title="Manual IP / Segmented VLAN Setup"
        text="Use manual IP setup if your TV sits on an isolated IoT VLAN where mDNS/Bonjour multicast discovery is blocked."
      />
      <Form.TextField id="ip" title="TV IPv4 Address" placeholder="192.168.1.50" value={ip} onChange={setIp} />
      <Form.TextField
        id="name"
        title="Room / TV Name"
        placeholder="Living Room Sony Bravia"
        value={name}
        onChange={setName}
      />
      <Form.TextField
        id="mac"
        title="TV MAC Address (Optional)"
        placeholder="AA:BB:CC:DD:EE:FF (for Wake-on-LAN across VLANs)"
        value={mac}
        onChange={setMac}
      />
      <Form.TextField id="remotePort" title="Remote Port" value={remotePort} onChange={setRemotePort} />
    </Form>
  );
}

function EditTvForm(props: { tv: UnifiedDeviceRecord; onSaved: () => void }) {
  const { pop } = useNavigation();
  const [name, setName] = useState(props.tv.name);
  const [ip, setIp] = useState(props.tv.endpoints.ip);
  const [lanMac, setLanMac] = useState(props.tv.lanMac ?? "");

  async function handleSave() {
    const normalizedMac = lanMac.trim() ? normalizeMacAddress(lanMac) : undefined;
    if (lanMac.trim() && !normalizedMac) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Invalid MAC Address",
        message: "Use format AA:BB:CC:DD:EE:FF",
      });
      return;
    }

    await upsertPairedTv(
      {
        ...props.tv,
        name: name.trim() || props.tv.name,
        lanMac: normalizedMac,
        endpoints: {
          ...props.tv.endpoints,
          ip: ip.trim() || props.tv.endpoints.ip,
        },
      },
      false
    );
    await showToast({ style: Toast.Style.Success, title: "Updated TV settings" });
    props.onSaved();
    pop();
  }

  return (
    <Form
      navigationTitle={`Edit ${props.tv.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Changes" icon={Icon.Check} onSubmit={handleSave} />
        </ActionPanel>
      }
    >
      <Form.TextField id="name" title="Display Name" value={name} onChange={setName} />
      <Form.TextField id="ip" title="IP Address" value={ip} onChange={setIp} />
      <Form.TextField
        id="lanMac"
        title="Wake-on-LAN MAC Address"
        placeholder="AA:BB:CC:DD:EE:FF"
        value={lanMac}
        onChange={setLanMac}
      />
    </Form>
  );
}

export default function ManageTvsCommand() {
  const [pairedTvs, setPairedTvs] = useState<UnifiedDeviceRecord[]>([]);
  const [activeId, setActiveId] = useState<string | undefined>();
  const [discovered, setDiscovered] = useState<DiscoveredTvCandidate[]>([]);
  const [scanning, setScanning] = useState(true);
  const [networkPermissionWarning, setNetworkPermissionWarning] = useState(false);

  const reloadState = useCallback(async (runDiscovery = true) => {
    const [saved, actId] = await Promise.all([listPairedTvs(), getActiveTvId()]);
    setPairedTvs(saved);
    setActiveId(actId ?? saved[0]?.id);

    if (runDiscovery) {
      setScanning(true);
      try {
        const found = await discoverAndroidTvs(2000);
        setDiscovered(found);
        setNetworkPermissionWarning(false);
      } catch (err) {
        if (isLocalNetworkPermissionError(err)) {
          setNetworkPermissionWarning(true);
          await showToast({
            style: Toast.Style.Failure,
            title: "macOS Local Network Blocked",
            message: "Enable Raycast in Privacy & Security → Local Network",
          });
        }
      } finally {
        setScanning(false);
      }
    }
  }, []);

  useEffect(() => {
    reloadState(true);
  }, [reloadState]);

  const unpairedCandidates = discovered.filter(
    (c) =>
      !pairedTvs.some(
        (p) => (c.btMac && p.btMac === c.btMac) || (c.castUuid && p.castUuid === c.castUuid) || p.endpoints.ip === c.ip
      )
  );

  async function handleTestConnection(tv: UnifiedDeviceRecord) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Connecting to ${tv.name}…` });
    try {
      const { client, updatedTv } = await connectResilientRemote(tv, 1800);
      client.disconnect();
      toast.style = Toast.Style.Success;
      toast.title = `${updatedTv.name} is online`;
      toast.message = `Connected to ${updatedTv.endpoints.ip}:${updatedTv.endpoints.remotePort}`;
      setNetworkPermissionWarning(false);
      await reloadState(false);
    } catch (err) {
      if (isLocalNetworkPermissionError(err)) {
        setNetworkPermissionWarning(true);
      }
      toast.style = Toast.Style.Failure;
      toast.title = `Could not reach ${tv.name}`;
      toast.message = err instanceof Error ? err.message : String(err);
    }
  }

  async function handleWakeTv(tv: UnifiedDeviceRecord) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Waking ${tv.name}…` });
    const clientCert = getOrCreateClientCertificate(environment.supportPath);
    const res = await orchestrateTvWake(
      {
        ip: tv.endpoints.ip,
        remotePort: tv.endpoints.remotePort,
        castPort: tv.endpoints.castPort,
        lanMac: tv.lanMac,
        btMac: tv.btMac,
        castUuid: tv.castUuid,
        remoteServerCertSha256: tv.remoteServerCertSha256,
      },
      clientCert
    );
    if (res.ok) {
      toast.style = Toast.Style.Success;
      toast.title = `${tv.name} is awake`;
      toast.message = res.methodUsed;
      await reloadState(false);
    } else {
      toast.style = Toast.Style.Failure;
      toast.title = `Wake timed out for ${tv.name}`;
      toast.message = "Enable Networked Standby / Remote Start in TV settings";
    }
  }

  return (
    <List isLoading={scanning} searchBarPlaceholder="Search paired or discovered Android TVs…">
      {networkPermissionWarning && (
        <List.Section title="macOS Local Network Permission Required">
          <List.Item
            title="Enable Local Network Access for Raycast"
            subtitle="Toggle Raycast ON in Privacy & Security → Local Network (if already ON, toggle OFF then ON)"
            icon={{ source: Icon.ExclamationMark, tintColor: Color.Orange }}
            actions={
              <ActionPanel>
                <Action
                  title="Open Local Network Privacy Settings"
                  icon={Icon.Gear}
                  onAction={() => open(LOCAL_NETWORK_SETTINGS_URL)}
                />
                <Action
                  title="Rescan Network"
                  icon={Icon.RotateAntiClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={() => reloadState(true)}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      <List.Section title="Paired Android TVs" subtitle={`${pairedTvs.length} saved`}>
        {pairedTvs.map((tv) => {
          const isActive = tv.id === activeId;
          const liveCandidate = discovered.find(
            (c) =>
              (tv.btMac && c.btMac === tv.btMac) ||
              (tv.castUuid && c.castUuid === tv.castUuid) ||
              c.ip === tv.endpoints.ip
          );

          return (
            <List.Item
              key={tv.id}
              title={tv.name}
              subtitle={`${tv.endpoints.ip}${tv.model ? ` • ${tv.model}` : ""}`}
              icon={{
                source: Icon.Monitor,
                tintColor: isActive ? Color.Green : Color.SecondaryText,
              }}
              accessories={[
                ...(liveCandidate ? [{ tag: { value: "Online", color: Color.Green } }] : []),
                ...(isActive ? [{ tag: { value: "Active TV", color: Color.Blue } }] : []),
                ...(tv.lanMac ? [{ text: "WoL Ready", icon: Icon.Bolt }] : []),
              ]}
              actions={
                <ActionPanel>
                  {!isActive && (
                    <Action
                      title="Set as Active TV"
                      icon={Icon.CheckCircle}
                      onAction={async () => {
                        await setActiveTv(tv.id);
                        await showToast({ style: Toast.Style.Success, title: `Switched to ${tv.name}` });
                        await reloadState(false);
                      }}
                    />
                  )}
                  <Action title="Test Connection" icon={Icon.Wifi} onAction={() => handleTestConnection(tv)} />
                  <Action
                    title="Wake TV"
                    icon={Icon.Bolt}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "w" }}
                    onAction={() => handleWakeTv(tv)}
                  />
                  <Action.Push
                    title="Re-Pair with New PIN"
                    icon={Icon.Key}
                    target={
                      <PinPairingForm
                        candidate={{
                          key: tv.id,
                          name: tv.name,
                          ip: tv.endpoints.ip,
                          model: tv.model,
                          btMac: tv.btMac,
                          castUuid: tv.castUuid,
                          remotePort: tv.endpoints.remotePort,
                          pairingPort: tv.endpoints.pairingPort,
                          castPort: tv.endpoints.castPort,
                          hasRemoteV2: true,
                          hasCastV2: true,
                        }}
                        customName={tv.name}
                        manualMac={tv.lanMac}
                        onPaired={() => reloadState(false)}
                      />
                    }
                  />
                  <Action.Push
                    title="Edit Name / IP / MAC"
                    icon={Icon.Pencil}
                    shortcut={Keyboard.Shortcut.Common.Edit}
                    target={<EditTvForm tv={tv} onSaved={() => reloadState(false)} />}
                  />
                  <Action
                    title="Rescan Network"
                    icon={Icon.RotateAntiClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={() => reloadState(true)}
                  />
                  <Action
                    title="Remove Paired TV"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["ctrl"], key: "x" }}
                    onAction={async () => {
                      if (
                        await confirmAlert({
                          title: `Remove ${tv.name}?`,
                          message: "You can pair this TV again anytime with a 6-character PIN.",
                          primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
                        })
                      ) {
                        await removePairedTv(tv.id);
                        await reloadState(false);
                      }
                    }}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>

      <List.Section title="Discovered on Local Network" subtitle={scanning ? "Scanning via Bonjour…" : undefined}>
        {unpairedCandidates.map((cand) => (
          <List.Item
            key={cand.key}
            title={cand.name}
            subtitle={`${cand.ip}${cand.model ? ` • ${cand.model}` : ""}`}
            icon={{ source: Icon.Monitor, tintColor: Color.Blue }}
            accessories={[
              cand.hasRemoteV2
                ? { tag: { value: "PIN Ready", color: Color.Green } }
                : { tag: { value: "Cast Only", color: Color.Yellow } },
            ]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Pair TV with 6-Digit PIN"
                  icon={Icon.Key}
                  target={<PinPairingForm candidate={cand} onPaired={() => reloadState(false)} />}
                />
                <Action
                  title="Rescan Network"
                  icon={Icon.RotateAntiClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={() => reloadState(true)}
                />
              </ActionPanel>
            }
          />
        ))}

        <List.Item
          title="Add Android TV by IP Address…"
          subtitle="Connect across VLANs or when Bonjour discovery is unavailable"
          icon={{ source: Icon.PlusCircle, tintColor: Color.SecondaryText }}
          actions={
            <ActionPanel>
              <Action.Push
                title="Add TV by IP Address"
                icon={Icon.PlusCircle}
                target={<ManualIpForm onPaired={() => reloadState(false)} />}
              />
              <Action
                title="Rescan Network"
                icon={Icon.RotateAntiClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => reloadState(true)}
              />
              <Action
                title="Open macOS Local Network Settings"
                icon={Icon.Gear}
                onAction={() => open(LOCAL_NETWORK_SETTINGS_URL)}
              />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}
