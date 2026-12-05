import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Detail,
  Form,
  Icon,
  List,
  LocalStorage,
  Toast,
  confirmAlert,
  popToRoot,
  showToast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { browseSmbServersStream } from "./bonjour";
import { listTailscalePeers, matchingTailscalePeers, resolveLanIp, TailscalePeer } from "./address-discovery";
import { connectionHostCandidates, loadConfig, saveConfig } from "./config";
import { orderedReachableHosts } from "./mount-runner";
import { findMatchingServer } from "./server-match";
import { ConfigureStep } from "./setup-configure";
import { ServerEditorForm } from "./server-editor-form";
import { DraftServer, newServerId } from "./types";
import {
  WizardStep,
  applyWizardSession,
  clearWizardSession,
  loadWizardSession,
  resetWizardDraft,
  setWizardStep,
  useWizard,
} from "./wizard-store";

type AddressResult = {
  lanIp?: string;
  routeIp?: string;
  unreachable?: boolean;
  matches: TailscalePeer[];
  tailscaleAvailable: boolean;
  checkingTailscale?: boolean;
};

function DiscardSetupAction() {
  return (
    <Action
      title="Discard Setup"
      style={Action.Style.Destructive}
      icon={Icon.XMarkCircle}
      onAction={async () => {
        const confirmed = await confirmAlert({
          title: "Discard setup draft?",
          message: "Your unfinished server and share selections will be removed.",
          primaryAction: { title: "Discard Draft", style: Alert.ActionStyle.Destructive },
          dismissAction: { title: "Keep Editing" },
        });
        if (!confirmed) return;
        resetWizardDraft();
        await clearWizardSession();
        await showToast({
          style: Toast.Style.Success,
          title: "Setup draft discarded",
          message: "Saved servers are unchanged; run Setup to start fresh",
        });
        await popToRoot();
      }}
    />
  );
}

function ClearSavedSetupAction() {
  return (
    <Action
      title="Clear All Saved Servers"
      style={Action.Style.Destructive}
      icon={Icon.Trash}
      onAction={async () => {
        const confirmed = await confirmAlert({
          title: "Clear all saved servers?",
          message:
            "This clears saved server and share configuration from Raycast and the optional config folder, and discards the current setup draft. macOS Keychain passwords are left alone.",
          primaryAction: { title: "Clear Saved Setup", style: Alert.ActionStyle.Destructive },
          dismissAction: { title: "Cancel" },
        });
        if (!confirmed) return;
        await saveConfig({ servers: [] });
        resetWizardDraft();
        await clearWizardSession();
        await showToast({ style: Toast.Style.Success, title: "Saved setup cleared" });
        await popToRoot();
      }}
    />
  );
}

function DiscoverStep({ resumeTo }: { resumeTo?: WizardStep } = {}) {
  const { draft, setDraft } = useWizard();
  const { push } = useNavigation();
  const [browsing, setBrowsing] = useState(true);
  const [browseNonce, setBrowseNonce] = useState(0);
  const [manualLabel, setManualLabel] = useState("");
  const [manualHost, setManualHost] = useState("");
  const [manualAlt, setManualAlt] = useState("");
  const [showManual, setShowManual] = useState(false);
  const [addressRefreshNonce, setAddressRefreshNonce] = useState(0);
  const [addressResults, setAddressResults] = useState<Record<string, AddressResult>>({});
  const tailscaleLookup = useRef<ReturnType<typeof listTailscalePeers> | null>(null);
  const checkedAddresses = useRef(new Map<string, string>());
  const resumed = useRef(false);
  const serverAddressesKey = draft.servers
    .map((server) => `${server.id}:${server.host}:${draft.altHosts[server.id] || ""}`)
    .join("|");

  useEffect(() => {
    setWizardStep("discover");
  }, []);

  useEffect(() => {
    if (!resumeTo || resumeTo === "discover" || resumed.current) return;
    resumed.current = true;
    const t = setTimeout(() => {
      push(<ConfigureStep />);
    }, 30);
    return () => clearTimeout(t);
  }, [resumeTo, push]);

  // Resolve addresses behind the Servers list as configured and Bonjour servers appear.
  // Reuse one Tailscale lookup for the whole screen; the refresh action starts a new one.
  useEffect(() => {
    const pending = draft.servers.filter(
      (server) => checkedAddresses.current.get(server.id) !== `${server.host}|${draft.altHosts[server.id] || ""}`,
    );
    if (!pending.length) return;
    for (const server of pending)
      checkedAddresses.current.set(server.id, `${server.host}|${draft.altHosts[server.id] || ""}`);
    let active = true;
    setAddressResults((previous) => {
      const next = { ...previous };
      for (const server of pending) delete next[server.id];
      return next;
    });
    if (!tailscaleLookup.current) tailscaleLookup.current = listTailscalePeers();
    void Promise.all(
      pending.map(async (server) => {
        const [lanIp, reachable] = await Promise.all([
          resolveLanIp(server.host),
          orderedReachableHosts(
            connectionHostCandidates(server.host, draft.altHosts[server.id] ? [draft.altHosts[server.id]] : []),
          ),
        ]);
        const routeHost = reachable[0];
        return {
          lanIp,
          routeIp: routeHost ? (await resolveLanIp(routeHost)) || routeHost : undefined,
          unreachable: !routeHost,
        };
      }),
    ).then((routes) => {
      if (!active) return;
      setAddressResults((previous) => {
        const next = { ...previous };
        pending.forEach((server, index) => {
          const current = next[server.id];
          next[server.id] = {
            lanIp: routes[index].lanIp,
            routeIp: routes[index].routeIp,
            unreachable: routes[index].unreachable,
            matches: current?.matches || [],
            tailscaleAvailable: current?.tailscaleAvailable || false,
            checkingTailscale: current?.checkingTailscale ?? true,
          };
        });
        return next;
      });
    });
    void tailscaleLookup.current
      .then((tailscale) => {
        if (!active) return;
        const matchesByServer = new Map(
          pending.map((server) => [server.id, matchingTailscalePeers(server.host, tailscale.peers)]),
        );
        setAddressResults((previous) => {
          const next = { ...previous };
          pending.forEach((server) => {
            next[server.id] = {
              lanIp: next[server.id]?.lanIp,
              matches: matchesByServer.get(server.id) || [],
              tailscaleAvailable: tailscale.available,
              checkingTailscale: false,
            };
          });
          return next;
        });
        setDraft((current) => {
          const altHosts = { ...current.altHosts };
          let changed = false;
          for (const server of pending) {
            const matches = matchesByServer.get(server.id) || [];
            if (
              matches.length !== 1 ||
              current.clearedAlternateIds.includes(server.id) ||
              current.altHosts[server.id]?.trim()
            ) {
              continue;
            }
            altHosts[server.id] = matches[0].ip;
            changed = true;
          }
          return changed ? { ...current, altHosts } : current;
        });
      })
      .catch(() => {
        if (!active) return;
        setAddressResults((previous) => {
          const next = { ...previous };
          for (const server of pending) {
            next[server.id] = { ...next[server.id], matches: [], tailscaleAvailable: false, checkingTailscale: false };
          }
          return next;
        });
      });
    return () => {
      active = false;
      for (const server of pending) {
        if (checkedAddresses.current.get(server.id) === `${server.host}|${draft.altHosts[server.id] || ""}`)
          checkedAddresses.current.delete(server.id);
      }
    };
  }, [serverAddressesKey, addressRefreshNonce]);

  // Bonjour only on Servers step. No "started" ref — Strict Mode aborts the first effect;
  // a ref guard would skip the real second run and leave browsing dead.
  useEffect(() => {
    if (resumeTo && resumeTo !== "discover") {
      setBrowsing(false);
      return;
    }

    const ac = new AbortController();
    let active = true;
    setBrowsing(true);

    browseSmbServersStream(
      (server) => {
        if (ac.signal.aborted) return;
        setDraft((d) => {
          const match = findMatchingServer(server, d.servers);
          if (match) {
            return {
              ...d,
              servers: d.servers.map((s) =>
                s.id === match.id ? { ...s, seenOnLan: true, label: s.label || server.label } : s,
              ),
            };
          }
          return {
            ...d,
            servers: [...d.servers, { ...server, origin: "discovered" as const }].sort((a, b) =>
              a.label.localeCompare(b.label),
            ),
          };
        });
      },
      { browseMs: 3000, signal: ac.signal },
    )
      .catch(async (e) => {
        if (ac.signal.aborted || !active) return;
        await showToast({
          style: Toast.Style.Failure,
          title: "Bonjour browse failed",
          message: e instanceof Error ? e.message : String(e),
        });
      })
      .finally(() => {
        if (active) setBrowsing(false);
      });

    return () => {
      active = false;
      ac.abort();
    };
  }, [setDraft, browseNonce, resumeTo]);

  function refreshBonjour() {
    setDraft((d) => ({
      ...d,
      servers: d.servers.map((s) => ({ ...s, seenOnLan: false })),
    }));
    setBrowseNonce((n) => n + 1);
  }

  function toggle(id: string) {
    setDraft((d) => {
      const selected = new Set(d.selectedIds);
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      return { ...d, selectedIds: [...selected] };
    });
  }

  function refreshAddresses() {
    tailscaleLookup.current = null;
    checkedAddresses.current.clear();
    setAddressResults({});
    setAddressRefreshNonce((nonce) => nonce + 1);
  }

  function editServer(s: DraftServer) {
    const detected = addressResults[s.id]?.matches.length === 1 ? addressResults[s.id].matches[0].ip : undefined;
    push(
      <ServerEditorForm
        server={{
          id: s.id,
          label: s.label,
          host: s.host,
          altHosts: draft.altHosts[s.id] ? [draft.altHosts[s.id]] : [],
        }}
        initialAlternateAddress={draft.altHosts[s.id] || detected}
        onSave={async (values) => {
          const alternate = values.altHosts.join(", ");
          setDraft((current) => ({
            ...current,
            servers: current.servers.map((entry) =>
              entry.id === s.id ? { ...entry, label: values.label, host: values.host } : entry,
            ),
            altHosts: { ...current.altHosts, [s.id]: alternate },
            clearedAlternateIds: alternate
              ? current.clearedAlternateIds.filter((serverId) => serverId !== s.id)
              : current.clearedAlternateIds.includes(s.id)
                ? current.clearedAlternateIds
                : [...current.clearedAlternateIds, s.id],
          }));
          await showToast({
            style: Toast.Style.Success,
            title: "Server details updated in setup",
            message: "Complete setup to save your changes",
          });
        }}
      />,
    );
  }

  function removeFromDraft(id: string, origin: DraftServer["origin"]) {
    setDraft((d) => ({
      ...d,
      servers: d.servers.filter((x) => x.id !== id),
      selectedIds: d.selectedIds.filter((x) => x !== id),
      removedConfiguredIds:
        origin === "configured" && !d.removedConfiguredIds.includes(id)
          ? [...d.removedConfiguredIds, id]
          : d.removedConfiguredIds,
    }));
  }

  function goNext() {
    if (draft.selectedIds.length === 0) {
      if (draft.removedConfiguredIds.length > 0) {
        void (async () => {
          const config = await loadConfig();
          const removed = new Set(draft.removedConfiguredIds);
          await saveConfig({ servers: config.servers.filter((server) => !removed.has(server.id)) });
          resetWizardDraft();
          await clearWizardSession();
          await showToast({ style: Toast.Style.Success, title: "Server changes saved" });
          await popToRoot();
        })().catch((error) =>
          showToast({ style: Toast.Style.Failure, title: "Could not save server changes", message: String(error) }),
        );
        return;
      }
      showToast({ style: Toast.Style.Failure, title: "Select at least one server" });
      return;
    }
    setDraft((current) => ({
      ...current,
      configureServerId: current.selectedIds[0] || "",
    }));
    setWizardStep("configure");
    push(<ConfigureStep />);
  }

  async function submitManual(values: { label?: string; host?: string; alt?: string }) {
    const host = (values.host || manualHost).trim();
    const alt = (values.alt || manualAlt).trim();
    const label = (values.label || manualLabel).trim() || host;
    if (!host) {
      await showToast({ style: Toast.Style.Failure, title: "Primary address is required" });
      return;
    }
    const primary = host;
    const altHost = alt;
    const candidate = { label, host: primary };

    const match = findMatchingServer(candidate, draft.servers);
    if (match) {
      const updateExisting = await confirmAlert({
        title: "Server already in list",
        message: `"${match.label}" (${match.host}) matches this entry. Update the existing server, or keep both as separate entries?`,
        primaryAction: { title: "Update Existing", style: Alert.ActionStyle.Default },
        dismissAction: { title: "Keep Both" },
      });
      if (updateExisting) {
        setDraft((d) => ({
          ...d,
          servers: d.servers.map((s) =>
            s.id === match.id ? { ...s, label, host: primary, seenOnLan: s.seenOnLan } : s,
          ),
          selectedIds: d.selectedIds.includes(match.id) ? d.selectedIds : [...d.selectedIds, match.id],
          altHosts: altHost ? { ...d.altHosts, [match.id]: altHost } : d.altHosts,
        }));
        setManualLabel("");
        setManualHost("");
        setManualAlt("");
        setShowManual(false);
        return;
      }
    }

    const id = newServerId();
    setDraft((d) => ({
      ...d,
      servers: [...d.servers, { id, label, host: primary, origin: "manual" as const }],
      selectedIds: [...d.selectedIds, id],
      altHosts: altHost ? { ...d.altHosts, [id]: altHost } : d.altHosts,
    }));
    setManualLabel("");
    setManualHost("");
    setManualAlt("");
    setShowManual(false);
  }

  if (showManual) {
    return (
      <Form
        navigationTitle="Add Server Manually"
        actions={
          <ActionPanel>
            <Action.SubmitForm title="Add Server" icon={Icon.Plus} onSubmit={submitManual} />
            <Action title="Cancel" icon={Icon.XMarkCircle} onAction={() => setShowManual(false)} />
          </ActionPanel>
        }
      >
        <Form.Description text="Display name is for Raycast. Primary address is tried first; Alternate is tried if it cannot reach the server. Use a hostname or IP address for either." />
        <Form.TextField
          id="label"
          title="Display name"
          placeholder="NAS1"
          value={manualLabel}
          onChange={setManualLabel}
        />
        <Form.TextField
          id="host"
          title="Primary address"
          placeholder="nas.local or 100.64.0.10"
          value={manualHost}
          onChange={setManualHost}
        />
        <Form.TextField
          id="alt"
          title="Alternate address (optional)"
          placeholder="nas.example.net or 100.64.0.10"
          value={manualAlt}
          onChange={setManualAlt}
        />
      </Form>
    );
  }

  const configured = draft.servers.filter((s) => s.origin === "configured");
  const discovered = draft.servers.filter((s) => s.origin === "discovered");
  const manual = draft.servers.filter((s) => s.origin === "manual");

  function renderServerItem(s: DraftServer) {
    const selected = draft.selectedIds.includes(s.id);
    const result = addressResults[s.id];
    const accessories: List.Item.Accessory[] = [];
    if (result?.routeIp) accessories.push({ text: { value: `IP ${result.routeIp}`, color: Color.Green } });
    else if (result?.unreachable) accessories.push({ text: { value: "Unreachable", color: Color.Red } });

    return (
      <List.Item
        key={s.id}
        title={s.label}
        subtitle={s.host}
        icon={
          selected
            ? { source: Icon.CheckCircle, tintColor: Color.Green }
            : { source: Icon.HardDrive, tintColor: Color.Red }
        }
        accessories={accessories}
        actions={
          <ActionPanel>
            <Action
              title={selected ? "Deselect Server" : "Select Server"}
              icon={selected ? Icon.Circle : Icon.CheckCircle}
              shortcut={{ modifiers: [], key: "space" }}
              onAction={() => toggle(s.id)}
            />
            <Action title="Next: Configure" icon={Icon.ArrowRight} onAction={goNext} />
            <Action
              title="Refresh Addresses"
              icon={Icon.MagnifyingGlass}
              shortcut={{ modifiers: ["cmd"], key: "d" }}
              onAction={refreshAddresses}
            />
            <Action title="Edit Server" icon={Icon.Pencil} onAction={() => editServer(s)} />
            <Action title="Add Server Manually" icon={Icon.Plus} onAction={() => setShowManual(true)} />
            <Action
              title="Refresh Bonjour"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={refreshBonjour}
            />
            <ClearSavedSetupAction />
            <Action
              title={s.origin === "configured" ? "Remove from Config" : "Remove from List"}
              style={Action.Style.Destructive}
              icon={Icon.Trash}
              onAction={async () => {
                if (s.origin === "configured") {
                  const ok = await confirmAlert({
                    title: `Remove ${s.label}?`,
                    message: "It will be deleted from saved config when you Complete setup.",
                    primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
                  });
                  if (!ok) return;
                }
                removeFromDraft(s.id, s.origin);
              }}
            />
            <DiscardSetupAction />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List
      isLoading={browsing}
      searchBarPlaceholder="Search servers — Return selects or deselects"
      navigationTitle="Setup · Servers"
    >
      {draft.servers.length === 0 && (
        <List.EmptyView
          title={browsing ? "Browsing Bonjour…" : "No share servers found"}
          description={
            browsing
              ? "Servers appear here as they’re found"
              : "Add a server manually or check you’re on the same network"
          }
          icon={Icon.Network}
          actions={
            <ActionPanel>
              <Action title="Refresh Bonjour" icon={Icon.ArrowClockwise} onAction={refreshBonjour} />
              <Action title="Add Server Manually" icon={Icon.Plus} onAction={() => setShowManual(true)} />
              <ClearSavedSetupAction />
            </ActionPanel>
          }
        />
      )}
      {configured.length > 0 && (
        <List.Section title="Configured" subtitle="Saved servers">
          {configured.map(renderServerItem)}
        </List.Section>
      )}
      {discovered.length > 0 && (
        <List.Section title="Discovered" subtitle="Nearby SMB servers">
          {discovered.map(renderServerItem)}
        </List.Section>
      )}
      {manual.length > 0 && <List.Section title="Added manually">{manual.map(renderServerItem)}</List.Section>}
      {draft.servers.length > 0 && (
        <List.Item
          title="Next: Configure"
          icon={Icon.ArrowRight}
          subtitle={
            browsing ? `Still browsing… ${draft.selectedIds.length} selected` : `${draft.selectedIds.length} selected`
          }
          actions={
            <ActionPanel>
              <Action title="Next: Configure" icon={Icon.ArrowRight} onAction={goNext} />
              <Action title="Refresh Addresses" icon={Icon.MagnifyingGlass} onAction={refreshAddresses} />
              <Action title="Add Server Manually" icon={Icon.Plus} onAction={() => setShowManual(true)} />
              <Action title="Refresh Bonjour" icon={Icon.ArrowClockwise} onAction={refreshBonjour} />
              <ClearSavedSetupAction />
              <DiscardSetupAction />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}

export default function Command() {
  const { hydrateFromConfig } = useWizard();
  const [ready, setReady] = useState(false);
  const [resumeTo, setResumeTo] = useState<WizardStep | undefined>();
  const [showWelcome, setShowWelcome] = useState(false);

  useEffect(() => {
    (async () => {
      const existing = await loadWizardSession();
      const cfg = await loadConfig();
      const shouldResume = Boolean(existing && (existing.draft.servers.length > 0 || existing.step !== "discover"));
      if (existing && shouldResume) {
        applyWizardSession(existing);
        setResumeTo(existing.step);
        setReady(true);
        return;
      }
      if (cfg.servers.length) {
        hydrateFromConfig(cfg);
      } else {
        // Avoid ghost servers left in the module store after LocalStorage was cleared
        resetWizardDraft();
      }
      const welcomed = await LocalStorage.getItem<boolean>("network-shares-welcome-seen");
      if (!welcomed && !cfg.servers.length && !shouldResume) setShowWelcome(true);
      setReady(true);
    })();
  }, [hydrateFromConfig]);

  if (!ready) {
    return <List isLoading={true} />;
  }
  if (showWelcome) {
    return (
      <Detail
        navigationTitle="Welcome to Network Shares"
        markdown={[
          `![Hard Drive](${Icon.HardDrive}?raycast-width=160&raycast-height=160&raycast-tintColor=green)`,
          "",
          "# Welcome to Network Shares",
          "Find share servers on your local network, choose the shares you need, and manage them from Raycast.",
          "",
          "### Get started",
          "1. Choose a discovered server, or add one by its address.",
          "2. Select the shares you want to save.",
          "3. Mount them from Network Shares whenever you need them.",
          "",
          "On first connection, macOS may ask you to sign in. You can choose to save the password in your login Keychain for future connections.",
        ].join("\n")}
        actions={
          <ActionPanel>
            <Action
              title="Start Setup"
              icon={Icon.Gear}
              onAction={async () => {
                await LocalStorage.setItem("network-shares-welcome-seen", true);
                setShowWelcome(false);
              }}
            />
          </ActionPanel>
        }
      />
    );
  }
  return <DiscoverStep resumeTo={resumeTo} />;
}
