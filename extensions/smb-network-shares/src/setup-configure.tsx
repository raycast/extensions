import {
  Action,
  ActionPanel,
  Alert,
  Detail,
  Form,
  Icon,
  Toast,
  confirmAlert,
  popToRoot,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { connectionHostCandidates, loadConfig, saveConfig } from "./config";
import { orderedReachableHosts } from "./mount-runner";
import { findMatchingServer, mergeServersIntoConfig } from "./server-match";
import { isShareMounted, listSharesWithFallback, listSmbMounts, mountShare } from "./smb";
import { DraftServer, SmbServer, WizardDraft } from "./types";
import { clearWizardSession, resetWizardDraft, setWizardStep, useWizard } from "./wizard-store";

function splitAlternates(value: string): string[] {
  return value
    .split(",")
    .map((address) => address.trim())
    .filter(Boolean);
}

function selectedServers(draft: WizardDraft): DraftServer[] {
  return draft.selectedIds
    .map((id) => draft.servers.find((server) => server.id === id))
    .filter((server): server is DraftServer => Boolean(server));
}

function reviewMarkdown(draft: WizardDraft): string {
  return [
    "# Review setup",
    "",
    ...selectedServers(draft).map((server) => {
      const shares = draft.selectedShares[server.id] || [];
      const alternates = splitAlternates(draft.altHosts[server.id] || "");
      return [
        `## ${server.label}`,
        `- Primary address: \`${server.host}\``,
        `- Alternate addresses: ${alternates.length ? alternates.map((a) => `\`${a}\``).join(", ") : "None"}`,
        `- User: \`${draft.creds[server.id]?.username || ""}\``,
        `- Shares (${shares.length}): ${shares.join(", ") || "None selected"}`,
        "",
      ].join("\n");
    }),
    "macOS manages SMB passwords. During sign-in, choose to remember the password in your login Keychain.",
  ].join("\n");
}

function PreviewSetup({ draft, onSave }: { draft: WizardDraft; onSave: (mountAfter: boolean) => Promise<void> }) {
  const { pop } = useNavigation();
  return (
    <Detail
      navigationTitle="Setup · Preview"
      markdown={reviewMarkdown(draft)}
      actions={
        <ActionPanel>
          <Action title="Save and Mount" icon={Icon.HardDrive} onAction={() => void onSave(true)} />
          <Action title="Save Only" icon={Icon.CheckCircle} onAction={() => void onSave(false)} />
          <Action title="Back to Configure" icon={Icon.ArrowLeft} onAction={pop} />
        </ActionPanel>
      }
    />
  );
}

export function ConfigureStep() {
  const { draft, setDraft } = useWizard();
  const { push, pop } = useNavigation();
  const [busy, setBusy] = useState(false);
  const [showNetworkOptions, setShowNetworkOptions] = useState(false);
  const [routeStatus, setRouteStatus] = useState<{ checking: boolean; reachable?: boolean; mounted: number }>({
    checking: true,
    mounted: 0,
  });
  const busyRef = useRef(false);
  const loadRequestRef = useRef(0);
  const selected = selectedServers(draft);
  const currentIndex = Math.max(
    0,
    selected.findIndex((server) => server.id === draft.configureServerId),
  );
  const currentServer = selected[currentIndex];
  const currentShares = currentServer ? draft.availableShares[currentServer.id] || [] : [];
  const currentChosen = currentServer ? draft.selectedShares[currentServer.id] || [] : [];
  const isLastServer = currentIndex === selected.length - 1;

  useEffect(() => {
    setWizardStep("configure");
  }, []);

  useEffect(() => {
    let active = true;
    if (!currentServer) {
      setRouteStatus({ checking: false, reachable: false, mounted: 0 });
      return () => {
        active = false;
      };
    }
    setRouteStatus({ checking: true, mounted: 0 });
    const hosts = connectionHostCandidates(currentServer.host, splitAlternates(draft.altHosts[currentServer.id] || ""));
    void Promise.all([orderedReachableHosts(hosts), listSmbMounts()]).then(([reachable, mounts]) => {
      if (!active) return;
      const configuredShares = draft.selectedShares[currentServer.id] || [];
      const mounted = configuredShares.filter((share) => isShareMounted(mounts, hosts, share)).length;
      setRouteStatus({ checking: false, reachable: reachable.length > 0, mounted });
    });
    return () => {
      active = false;
    };
  }, [currentServer?.id, currentServer?.host, draft.altHosts, draft.selectedShares]);

  useEffect(() => {
    if (selected.length && !selected.some((server) => server.id === draft.configureServerId)) {
      setDraft((current) => ({ ...current, configureServerId: selected[0].id }));
    }
  }, [selected, draft.configureServerId, setDraft]);

  function updateCredentials(id: string, value: string) {
    loadRequestRef.current += 1;
    setDraft((current) => {
      const previous = current.creds[id] || { username: "" };
      if (previous.username === value) return current;
      return {
        ...current,
        creds: { ...current.creds, [id]: { username: value } },
        availableShares: { ...current.availableShares, [id]: [] },
        selectedShares: { ...current.selectedShares, [id]: [] },
      };
    });
  }

  async function loadShares() {
    if (busyRef.current || !currentServer) return;
    const requestId = ++loadRequestRef.current;
    const server = currentServer;
    const username = draft.creds[server.id]?.username?.trim();
    const primaryHost = server.host;
    const alternateText = draft.altHosts[server.id] || "";
    busyRef.current = true;
    setBusy(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: `Checking ${server.label}` });
    try {
      if (!username) {
        toast.style = Toast.Style.Failure;
        toast.title = `${server.label}: enter a username`;
        toast.message = "The username tells macOS which SMB account to use.";
        return;
      }
      const candidates = connectionHostCandidates(primaryHost, splitAlternates(alternateText));
      let reachable = await orderedReachableHosts(candidates);
      if (requestId !== loadRequestRef.current) return;
      if (!reachable.length) {
        toast.style = Toast.Style.Failure;
        toast.title = `${server.label} is unreachable`;
        toast.message = "Check the network or edit the server addresses, then retry.";
        setRouteStatus({ checking: false, reachable: false, mounted: 0 });
        return;
      }

      let result = await listSharesWithFallback(reachable, username);
      if (!result.shares.length && result.error) {
        toast.message = `Sign in to ${server.label} with macOS`;
        const knownShare = draft.selectedShares[server.id]?.[0] || draft.availableShares[server.id]?.[0];
        const auth = await mountShare(username, reachable[0], knownShare);
        if (requestId !== loadRequestRef.current) return;
        if (!auth.ok) {
          toast.style = Toast.Style.Failure;
          toast.title = `Could not connect to ${server.label}`;
          toast.message = auth.error;
          return;
        }

        toast.message = "Loading shares after macOS sign-in…";
        reachable = await orderedReachableHosts(candidates);
        if (requestId !== loadRequestRef.current) return;
        result = await listSharesWithFallback(reachable.length ? reachable : candidates, username);
      }
      if (requestId !== loadRequestRef.current) return;

      if (result.error && !result.shares.length) {
        toast.style = Toast.Style.Failure;
        toast.title = `Could not load ${server.label} shares`;
        toast.message = result.error;
        return;
      }

      const mounts = await listSmbMounts();
      if (requestId !== loadRequestRef.current) return;
      const mountedShares = result.shares.filter((share) => isShareMounted(mounts, candidates, share));
      setDraft((current) => {
        if (
          current.configureServerId !== server.id ||
          current.creds[server.id]?.username?.trim() !== username ||
          current.servers.find((item) => item.id === server.id)?.host !== primaryHost ||
          (current.altHosts[server.id] || "") !== alternateText
        )
          return current;
        const previous = (current.selectedShares[server.id] || []).filter((share) => result.shares.includes(share));
        const hadShareList = Boolean(current.availableShares[server.id]?.length);
        return {
          ...current,
          availableShares: { ...current.availableShares, [server.id]: result.shares },
          selectedShares: {
            ...current.selectedShares,
            [server.id]: hadShareList ? previous : mountedShares.length ? mountedShares : result.shares,
          },
        };
      });
      toast.style = Toast.Style.Success;
      toast.title = `${server.label} is ready`;
      toast.message = `${result.shares.length} shares loaded${mountedShares.length ? ` · ${mountedShares.length} already mounted` : ""}. ${isLastServer ? "Review setup when ready." : "Choose shares, then continue to the next server."}`;
      setRouteStatus({ checking: false, reachable: true, mounted: mountedShares.length });
    } catch (error) {
      toast.style = Toast.Style.Failure;
      if (requestId !== loadRequestRef.current) return;
      toast.title = `Could not load ${server.label} shares`;
      toast.message = error instanceof Error ? error.message : String(error);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function changeServer(offset: number) {
    const next = selected[currentIndex + offset];
    if (next) {
      loadRequestRef.current += 1;
      setDraft((current) => ({ ...current, configureServerId: next.id }));
    }
  }

  async function save(mountAfter: boolean) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const selectedBuilt: SmbServer[] = selected.map((server) => ({
        id: server.id,
        label: server.label,
        host: server.host,
        username: draft.creds[server.id]?.username?.trim() || "",
        altHosts: splitAlternates(draft.altHosts[server.id] || ""),
        shares: draft.selectedShares[server.id] || [],
      }));
      if (!selectedBuilt.length) {
        await showToast({ style: Toast.Style.Failure, title: "Select at least one server" });
        return;
      }
      const incomplete = selectedBuilt.find((server) => !server.username || !server.shares.length);
      if (incomplete) {
        await showToast({
          style: Toast.Style.Failure,
          title: `${incomplete.label} is not ready`,
          message: incomplete.username ? "Load and select at least one share" : "Enter a username",
        });
        return;
      }

      const existing = await loadConfig();
      const resolved: SmbServer[] = [];
      for (const server of selectedBuilt) {
        const duplicate = existing.servers.find(
          (saved) =>
            saved.id !== server.id &&
            findMatchingServer(server, [saved]) &&
            !draft.removedConfiguredIds.includes(saved.id),
        );
        if (!duplicate) {
          resolved.push(server);
          continue;
        }
        const update = await confirmAlert({
          title: "Server already saved",
          message: `"${server.label}" matches saved "${duplicate.label}" (${duplicate.host}). Update that entry?`,
          primaryAction: { title: "Update Existing", style: Alert.ActionStyle.Default },
          dismissAction: { title: "Cancel" },
        });
        if (!update) return;
        resolved.push({ ...server, id: duplicate.id });
      }

      const merged = mergeServersIntoConfig(existing.servers, resolved, draft.removedConfiguredIds);
      await saveConfig({ servers: merged });
      resetWizardDraft();
      await clearWizardSession();
      if (mountAfter) {
        await showToast({ style: Toast.Style.Animated, title: "Setup saved", message: "Mounting shares…" });
        const { runMountAll } = await import("./mount-runner");
        await runMountAll();
      } else {
        await showToast({
          style: Toast.Style.Success,
          title: "Setup saved",
          message: `${merged.length} server(s) in config`,
        });
      }
      await popToRoot();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: mountAfter ? "Save or mount failed" : "Save failed",
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function discard() {
    const confirmed = await confirmAlert({
      title: "Discard setup draft?",
      message: "Your unfinished server and share selections will be removed.",
      primaryAction: { title: "Discard Draft", style: Alert.ActionStyle.Destructive },
      dismissAction: { title: "Keep Editing" },
    });
    if (!confirmed) return;
    resetWizardDraft();
    await clearWizardSession();
    await showToast({ style: Toast.Style.Success, title: "Setup draft discarded" });
    await popToRoot();
  }

  if (!currentServer) {
    return <Detail navigationTitle="Setup · Configure" markdown="Select at least one server to continue setup." />;
  }

  const currentLabel = `${currentIndex + 1} of ${selected.length} · ${currentServer.label}`;
  const statusText = routeStatus.checking
    ? "Checking connection and mounted shares…"
    : !routeStatus.reachable
      ? "Unreachable · Check the network, or go back to Servers to edit this address."
      : currentShares.length && routeStatus.mounted === currentShares.length
        ? `Already mounted · ${routeStatus.mounted}/${currentShares.length} selected shares. Continue to the next server.`
        : currentShares.length
          ? `Ready · ${routeStatus.mounted}/${currentShares.length} selected shares already mounted.`
          : "Server reachable · load shares to authenticate and choose what to save.";

  return (
    <Form
      navigationTitle={`Setup · ${currentLabel}`}
      isLoading={busy}
      actions={
        <ActionPanel>
          {currentChosen.length > 0 && !isLastServer ? (
            <Action
              title={`Continue to ${selected[currentIndex + 1].label}`}
              icon={Icon.ArrowRight}
              onAction={() => changeServer(1)}
            />
          ) : currentChosen.length > 0 ? (
            <Action
              title="Review and Complete Setup"
              icon={Icon.CheckCircle}
              onAction={() => push(<PreviewSetup draft={draft} onSave={save} />)}
            />
          ) : !currentShares.length ? (
            <Action title="Connect and Load Shares" icon={Icon.MagnifyingGlass} onAction={() => void loadShares()} />
          ) : null}
          {currentShares.length > 0 && (
            <Action title="Refresh Shares" icon={Icon.ArrowClockwise} onAction={() => void loadShares()} />
          )}
          {currentIndex > 0 ? (
            <Action
              title={`Previous Server · ${selected[currentIndex - 1].label}`}
              icon={Icon.ArrowLeft}
              onAction={() => changeServer(-1)}
            />
          ) : (
            <Action title="Back to Servers" icon={Icon.ArrowLeft} onAction={pop} />
          )}
          <Action
            title={showNetworkOptions ? "Hide Network Options" : "Show Network Options"}
            icon={Icon.Network}
            onAction={() => setShowNetworkOptions((value) => !value)}
          />
          <Action
            title="Discard Setup"
            style={Action.Style.Destructive}
            icon={Icon.XMarkCircle}
            onAction={() => void discard()}
          />
        </ActionPanel>
      }
    >
      <Form.Description text={`Server ${currentLabel}. ${statusText}`} />
      <Form.Description text="Enter this server’s username, then connect and load its shares. If macOS needs a password, its sign-in dialog appears. Raycast will retry loading shares when sign-in finishes." />
      <Form.TextField
        id={`username_${currentServer.id}`}
        title="Username"
        placeholder="username"
        value={draft.creds[currentServer.id]?.username || ""}
        onChange={(value) => updateCredentials(currentServer.id, value)}
      />
      {currentShares.length ? (
        <Form.TagPicker
          id={`shares_${currentServer.id}`}
          title="Shares"
          value={currentChosen}
          onChange={(value) => {
            loadRequestRef.current += 1;
            setDraft((current) => ({
              ...current,
              selectedShares: { ...current.selectedShares, [currentServer.id]: value },
            }));
          }}
        >
          {currentShares.map((share) => (
            <Form.TagPicker.Item key={share} value={share} title={share} />
          ))}
        </Form.TagPicker>
      ) : (
        <Form.Description text="Shares will appear here after this server connects." />
      )}
      {currentShares.length > 0 && currentChosen.length === 0 && (
        <Form.Description text="Select at least one share above to continue." />
      )}
      {(showNetworkOptions || draft.altHosts[currentServer.id]) && (
        <Form.TextField
          id={`alternate_${currentServer.id}`}
          title="Alternate address"
          placeholder="100.64.0.10 or nas.example.net"
          value={draft.altHosts[currentServer.id] || ""}
          onChange={(value) => {
            loadRequestRef.current += 1;
            setDraft((current) => ({
              ...current,
              altHosts: { ...current.altHosts, [currentServer.id]: value },
              clearedAlternateIds: value.trim()
                ? current.clearedAlternateIds.filter((id) => id !== currentServer.id)
                : !current.altHosts[currentServer.id]?.trim() || current.clearedAlternateIds.includes(currentServer.id)
                  ? current.clearedAlternateIds
                  : [...current.clearedAlternateIds, currentServer.id],
            }));
          }}
        />
      )}
    </Form>
  );
}
