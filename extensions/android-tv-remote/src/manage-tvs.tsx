import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Form,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  environment,
  open,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useCachedPromise, usePromise } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  UnifiedDeviceRecord,
  getActiveTvId,
  listPairedTvs,
  patchPairedTv,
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
      if (!props.customName && info.serverName) {
        setTvName((prev) => (prev.startsWith("Android TV (") ? info.serverName! : prev));
      }
      await showToast({
        style: Toast.Style.Animated,
        title: "6-character PIN displayed on TV",
        message: `Enter the code shown on ${props.candidate.name}`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setPromptError(msg);
      await showFailureToast(err, { title: "Could not start pairing" });
    } finally {
      setStartingPrompt(false);
    }
  }, [props.candidate.ip, props.candidate.name, props.candidate.pairingPort, props.customName]);

  useEffect(() => {
    triggerTvPinOverlay();
    return () => {
      sessionRef.current?.close();
    };
  }, [triggerTvPinOverlay]);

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
      await showFailureToast(err, { title: "Pairing failed" });
      setPinError(msg);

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
      <Form.TextField
        id="tvName"
        title="Display Name"
        placeholder="e.g. Living Room TV"
        value={tvName}
        onChange={setTvName}
      />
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
      await showFailureToast(err, { title: "TV Unreachable" });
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
      <Form.TextField
        id="remotePort"
        title="Remote Port"
        placeholder="6466"
        value={remotePort}
        onChange={setRemotePort}
      />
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

    await patchPairedTv(props.tv.id, (latest) => ({
      ...latest,
      name: name.trim() || latest.name,
      lanMac: normalizedMac,
      endpoints: {
        ...latest.endpoints,
        ip: ip.trim() || latest.endpoints.ip,
      },
    }));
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
      <Form.TextField id="name" title="Display Name" placeholder="Living Room TV" value={name} onChange={setName} />
      <Form.TextField id="ip" title="IP Address" placeholder="192.168.1.50" value={ip} onChange={setIp} />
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
  const [permissionBlockedOverride, setPermissionBlockedOverride] = useState(false);

  const {
    data: savedData,
    isLoading: loadingSaved,
    error: savedError,
    revalidate: revalidateSaved,
  } = useCachedPromise(
    async () => {
      const [saved, actId] = await Promise.all([listPairedTvs(), getActiveTvId()]);
      return { pairedTvs: saved, activeId: actId ?? saved[0]?.id };
    },
    [],
    { keepPreviousData: true }
  );

  const {
    data: discovered = [],
    isLoading: scanning,
    error: discoveryError,
    revalidate: revalidateDiscovery,
  } = usePromise(discoverAndroidTvs, [2000], {
    onError: (err) => {
      showFailureToast(err, {
        title: isLocalNetworkPermissionError(err) ? "macOS Local Network Blocked" : "Network scan failed",
      });
    },
  });

  const pairedTvs = savedData?.pairedTvs ?? [];
  const activeId = savedData?.activeId;
  const networkPermissionWarning =
    permissionBlockedOverride || Boolean(discoveryError && isLocalNetworkPermissionError(discoveryError));

  const reloadAll = useCallback(
    (includeDiscovery = false) => {
      revalidateSaved();
      if (includeDiscovery) {
        setPermissionBlockedOverride(false);
        revalidateDiscovery();
      }
    },
    [revalidateDiscovery, revalidateSaved]
  );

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
      setPermissionBlockedOverride(false);
      reloadAll(false);
    } catch (err) {
      if (isLocalNetworkPermissionError(err)) {
        setPermissionBlockedOverride(true);
      }
      await showFailureToast(err, { title: `Could not reach ${tv.name}` });
    }
  }

  async function handleWakeTv(tv: UnifiedDeviceRecord) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Waking ${tv.name}…` });
    try {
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
      if (!res.ok) {
        throw new Error("Enable Networked Standby / Remote Start in TV settings.");
      }
      toast.style = Toast.Style.Success;
      toast.title = `${tv.name} is awake`;
      toast.message = res.methodUsed;
      reloadAll(false);
    } catch (err) {
      await showFailureToast(err, { title: `Wake timed out for ${tv.name}` });
    }
  }

  if (savedError && !savedData) {
    return (
      <List>
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
          title="Could Not Load Paired TVs"
          description={savedError.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.RotateAntiClockwise} onAction={() => reloadAll(true)} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List isLoading={loadingSaved || scanning} searchBarPlaceholder="Search paired or discovered Android TVs…">
      {discoveryError && (
        <List.Section title="Network Scan Error">
          <List.Item
            title={
              networkPermissionWarning
                ? "Enable Local Network Access for Raycast"
                : "Could Not Scan Local Network for TVs"
            }
            subtitle={
              networkPermissionWarning
                ? "Toggle Raycast ON in Privacy & Security → Local Network (if already ON, toggle OFF then ON)"
                : discoveryError.message
            }
            icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
            actions={
              <ActionPanel>
                <Action title="Retry Network Scan" icon={Icon.RotateAntiClockwise} onAction={() => reloadAll(true)} />
                <Action
                  title="Open Local Network Privacy Settings"
                  icon={Icon.Gear}
                  onAction={() => open(LOCAL_NETWORK_SETTINGS_URL)}
                />
                <Action.Push
                  title="Add TV by IP Address"
                  icon={Icon.PlusCircle}
                  target={<ManualIpForm onPaired={() => reloadAll(false)} />}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {!discoveryError && networkPermissionWarning && (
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
                  onAction={() => reloadAll(true)}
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
                        reloadAll(false);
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
                        onPaired={() => reloadAll(false)}
                      />
                    }
                  />
                  <Action.Push
                    title="Edit Name / IP / MAC"
                    icon={Icon.Pencil}
                    shortcut={Keyboard.Shortcut.Common.Edit}
                    target={<EditTvForm tv={tv} onSaved={() => reloadAll(false)} />}
                  />
                  <Action
                    title="Rescan Network"
                    icon={Icon.RotateAntiClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={() => reloadAll(true)}
                  />
                  <Action
                    title="Remove Paired TV"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={async () => {
                      if (
                        await confirmAlert({
                          title: `Remove ${tv.name}?`,
                          message: "You can pair this TV again anytime with a 6-character PIN.",
                          primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
                        })
                      ) {
                        await removePairedTv(tv.id);
                        reloadAll(false);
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
                  target={<PinPairingForm candidate={cand} onPaired={() => reloadAll(false)} />}
                />
                <Action
                  title="Rescan Network"
                  icon={Icon.RotateAntiClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={() => reloadAll(true)}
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
                target={<ManualIpForm onPaired={() => reloadAll(false)} />}
              />
              <Action
                title="Rescan Network"
                icon={Icon.RotateAntiClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => reloadAll(true)}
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
