import { currentFavorites, favoriteId } from "./favorite-model";
import { FavoriteAction } from "./favorite-actions";
import { useFavorites } from "./favorite-store";
import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  environment,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { Fragment, useRef, useState } from "react";
import { type RouteFocus } from "./route";
import { readStatus } from "./status";
import { pendingChange, clearInterruptedChange, resolveChange, withChangeLock } from "./changes";
import {
  checkResolverTunnel,
  dnsState,
  leftoverDNS,
  readDNS,
  repairPlan,
  repairDNS,
  repairWindowMs,
  tunnelResolvers,
} from "./dns";
import { changeConnection, openCommand, setupAction } from "./control";
import { NetShieldSettings } from "./manage-netshield";
import { ServerBrowser } from "./search-servers";
import { Setup } from "./setup";
import { NoMatches, useListFilter } from "./no-matches";
import { appearance, attention, drawRoute, formatList, loadIcon, plain, tint } from "./ui";

const networkSettings = "x-apple.systempreferences:com.apple.Network-Settings.extension";

export default function Command() {
  const filter = useListFilter();
  const favorites = useFavorites();
  const abortable = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  // Drives the drawing only. The CLI’s own state still decides what each row says.
  const [request, setRequest] = useState<{ kind: "connect" | "reconnect"; motionId: number; done?: boolean }>();
  // The route that was active when a disconnect was requested here. Drawing only.
  const [left, setLeft] = useState<{ secureCore?: boolean; motionId: number }>();
  const selected = useRef<string>(undefined);
  // One-time animations must not replay when a row or this view is revisited.
  const settle = () => {
    setRequest((value) => (value?.done ? undefined : value));
    setLeft(undefined);
  };
  const { data, isLoading, revalidate } = usePromise(
    async () => {
      // The plan determines whether exact-server Reconnect can be offered.
      const [report, allServices, pending] = await Promise.all([
        readStatus(abortable.current?.signal, "plan"),
        readDNS(),
        pendingChange(environment.supportPath),
      ]);
      const services =
        report.status?.state === "Disconnected" || report.status?.state === "Dropped" ? allServices : undefined;
      const dns = dnsState(services);
      const tunnel =
        report.status?.state === "Disconnected" && (dns === "present" || dns === "mixed")
          ? await checkResolverTunnel()
          : undefined;
      const plan =
        !pending && report.status?.state === "Disconnected" && report.officialApp === false && tunnel === "clear"
          ? await repairPlan(environment.supportPath, services, Date.now, async () => tunnel)
          : undefined;
      return { ...report, dns, tunnel, leftover: leftoverDNS(services), pending, plan };
    },
    [],
    { abortable },
  );

  async function runGuarded(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  }

  async function requestConnection(kind: "connect" | "reconnect") {
    setLeft(undefined);
    setRequest(undefined);
    const next = { kind, motionId: Date.now() };
    const confirmed = await changeConnection(kind, {
      onRequest: () => {
        // A filter for the previous state can hide both the request and its result.
        filter.onSearchTextChange("");
        setRequest(next);
      },
      refresh: async () => (await revalidate()).status,
    });
    setRequest(confirmed ? { ...next, done: true } : undefined);
  }

  // Keep the last result on screen while rechecking. Raycast’s loading bar shows the
  // work, and every action that depends on fresh status waits for it.
  const checking = isLoading && !data;
  const pending = data?.pending;
  if (
    !pending &&
    data?.step &&
    (!data.status?.state || (data.step === "setup" && data.status.state === "Disconnected"))
  )
    return <Setup report={data} retry={revalidate} isLoading={isLoading} />;

  const status = data?.status?.state ? data.status : undefined;
  const state = status?.state;
  const helperIssue = !!status && status.helper !== "present";
  const appIssue = !!status && data?.officialApp !== false;
  const ready = !!status && !pending && !helperIssue && !appIssue;
  const canReconnect = ready && !!resolveChange({ kind: "reconnect" }, status);
  // Clearing a marker requires a settled, readable state.
  const canReview = !!pending && !!status && state !== "Connecting";
  const plan = data?.plan;
  const checkDNS = state === "Disconnected" && !plan && data?.dns !== "absent";
  const tunnelActive = checkDNS && data?.tunnel === "active";
  const tunnelUnknown = checkDNS && data?.tunnel === "unknown";
  const canOpenNetwork = checkDNS && !tunnelActive && !tunnelUnknown;

  const location = [status?.city, status?.country].filter(Boolean).join(", ");
  // Longer places don’t fit the list row. The drawing beside it shows the country.
  const place = location && { value: location.length > 32 ? status?.city || location : location, tooltip: location };
  // Say which service is affected, why it matters and what to do.
  const leftover = data?.leftover ?? [];
  // macOS service names can contain commas, for example a slot and a port.
  const names = leftover.length
    ? formatList(leftover.map(({ name }) => (name.includes(",") ? `**“${plain(name)}”**` : `**${plain(name)}**`)))
    : "";
  const dnsProblem = `${names} still ${leftover.length === 1 ? "uses" : "use"} Proton’s tunnel DNS. Websites may not load while disconnected.`;
  const heading = checking ? "Checking Connection…" : (state ?? "Unknown");
  let recovery: string | undefined;
  const notices: { title: string; text: string; action?: "restore" | "network" | "refresh" | "privacy" | "setup" }[] =
    [];

  if (pending)
    notices.push({
      title: "VPN Change Pending",
      text: !status
        ? "Raycast found a change lock but couldn’t read the CLI. Wait for any VPN operation to finish, then check the Homebrew CLI installation. Use **Locate Change Lock** only after confirming no VPN process is active."
        : canReview
          ? "Wait for the CLI to finish, then press **⌘R**. If the warning remains, choose **Review Interrupted Change**."
          : "Wait for the CLI to finish connecting, then press **⌘R**.",
    });
  if (status && state === "Dropped") {
    if (!pending && !canReconnect)
      recovery = data?.officialApp
        ? "Quit the official app first"
        : appIssue
          ? "Check that the official app is closed"
          : helperIssue
            ? "Check Setup and Privacy"
            : status.free
              ? "Paid plan required"
              : status.available === false
                ? "Last server unavailable"
                : "Route or session unknown";
    if (data?.dns === "present" || data?.dns === "mixed")
      notices.push({
        title: "Tunnel DNS Still Set",
        text: "Reconnect or disconnect first, then check DNS here.",
      });
  } else if (status && state) {
    if (plan)
      notices.push({
        title: "Proton DNS Still Set",
        action: "restore",
        text: [
          dnsProblem,
          `Press **Return** to review **Restore Automatic DNS**. Available until **${new Date(plan.time + repairWindowMs).toLocaleTimeString([], { timeStyle: "short" })}**.`,
        ].join("\n\n"),
      });
    else if (checkDNS)
      notices.push(
        data?.dns === "unknown"
          ? {
              title: "DNS Not Verified",
              action: "network",
              text:
                "Raycast couldn’t read your DNS settings. Press **⌘R** to check again.\n\nIf this continues, press **Return** to open Network settings. Open each connected service, then **Details… → DNS**. If you see `" +
                tunnelResolvers.join("` or `") +
                "`, remove only those addresses.",
            }
          : tunnelActive
            ? {
                title: "Another VPN May Use This DNS",
                action: "refresh",
                text: [
                  `${names} still ${leftover.length === 1 ? "has" : "have"} Proton’s DNS servers set. Another tunnel may use them, so Raycast won’t change them.`,
                  "If that VPN uses Proton DNS by design, leave DNS unchanged. Otherwise, disconnect the VPN or turn off your Tailscale exit node, then press **⌘R**.",
                ].join("\n\n"),
              }
            : tunnelUnknown
              ? {
                  title: "Tunnel Check Failed",
                  action: "refresh",
                  text: [
                    `${names} still ${leftover.length === 1 ? "uses" : "use"} Proton’s DNS servers, but Raycast couldn’t check whether another active tunnel is using them.`,
                    "Raycast can’t restore DNS until this check succeeds. Press **⌘R** to check again.",
                    "Disconnect any other VPN or WireGuard tunnel before changing DNS settings.",
                  ].join("\n\n"),
                }
              : {
                  title: "Proton DNS Still Set",
                  action: "network",
                  text: [
                    dnsProblem,
                    "### Fix this in System Settings",
                    [
                      "1. Press **Return** to open Network settings.",
                      `2. For ${leftover.length === 1 ? "that service" : "each listed service"}, choose **Details… → DNS**.`,
                      `3. Remove only \`${tunnelResolvers[0]}\` and \`${tunnelResolvers[1]}\` with **−**.${leftover.some(({ keep }) => keep) ? " Keep the other addresses." : ""}`,
                      "4. Click **OK**, return here and press **⌘R**.",
                    ].join("\n"),
                    "Restore any custom DNS you used before connecting. Raycast can restore automatic DNS only within an hour of a verified disconnect.",
                  ].join("\n\n"),
                },
      );
    if (helperIssue) {
      const setup = state === "Disconnected" && !pending;
      const guide = setup ? "Set up Proton VPN" : "Setup and Privacy";
      notices.push({
        title: "Check CLI Helper",
        action: setup ? "setup" : "privacy",
        text:
          data?.step === "mismatch"
            ? `**The root helper differs from the active CLI.** Review **${guide}** before making a new connection.`
            : `**The CLI helper needs attention.** Review **${guide}** before making a new connection.`,
      });
    }
    if (appIssue)
      notices.push(
        data?.officialApp
          ? {
              title: "Official App Running",
              action: "refresh",
              text: "The official app manages a separate VPN connection. Quit it, then refresh before connecting with the CLI.",
            }
          : {
              title: "Official App Not Checked",
              action: "refresh",
              text: "**Couldn’t check whether the official app is running.** Make sure it’s closed, then refresh before connecting.",
            },
      );
  }

  // Setup returns here for active tunnels, so only offer it when it has a next step.
  const canSetUp =
    !isLoading &&
    !!data &&
    !pending &&
    (!status || (appIssue && !helperIssue && state === "Connected") || (state === "Disconnected" && !ready));
  const idle = !busy && !isLoading;
  const actions = {
    refresh: idle && (
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={() => {
          setRequest(undefined);
          setLeft(undefined);
          revalidate();
        }}
      />
    ),
    restore: idle && plan && (
      <Action
        title="Restore Automatic DNS"
        icon={Icon.ArrowCounterClockwise}
        style={Action.Style.Destructive}
        onAction={() =>
          runGuarded(async () => {
            if (
              !(await confirmAlert({
                title: "Restore Automatic DNS?",
                message:
                  `Raycast will remove Proton’s DNS addresses from ${plan.names.length === 1 ? "this service" : "these services"}. ${plan.names.length === 1 ? "It" : "They"} used automatic DNS before you connected.\n\n` +
                  plan.names.join("\n") +
                  "\n\nThe CLI may have reconnected. Cancel if you changed VPN sessions, networks, or DNS since connecting. Websites may briefly stop loading.",
                icon: attention,
                primaryAction: { title: "Restore Automatic DNS", style: Alert.ActionStyle.Destructive },
              }))
            )
              return;
            const toast = await showToast({ style: Toast.Style.Animated, title: "Checking and restoring DNS…" });
            const result = await withChangeLock(environment.supportPath, (fd) =>
              repairDNS(environment.supportPath, fd, plan, () => readStatus()),
            );
            if (typeof result === "object" && result.ok) {
              toast.style = Toast.Style.Success;
              toast.title = "Automatic DNS restored";
              toast.message =
                result.restored.length === 1
                  ? "Restored 1 network service."
                  : `Restored ${result.restored.length} network services.`;
            } else {
              toast.style = Toast.Style.Failure;
              toast.title = "Couldn’t verify DNS restoration";
              if (result === "busy") {
                toast.message = "A VPN change is pending.";
              } else if (typeof result === "object" && result.restored.length > 0) {
                toast.title =
                  result.restored.length === plan.names.length
                    ? "DNS reset, but verification failed"
                    : `DNS reset on ${result.restored.length} of ${plan.names.length} services`;
                toast.message =
                  result.reason === "tunnel"
                    ? "Check the other VPN."
                    : result.reason === "expired"
                      ? "Repair window expired."
                      : "Check DNS in Network settings.";
              } else if (typeof result === "object" && result.reason === "tunnel") {
                toast.message = "Another VPN may use this DNS.";
              } else if (typeof result === "object" && result.reason === "expired") {
                toast.message = "The one-hour window expired.";
              } else {
                toast.message = "Check Network settings.";
              }
            }
            await revalidate();
          })
        }
      />
    ),
    network: idle && canOpenNetwork && (
      <Action.Open title="Open Network Settings" icon={Icon.Network} target={networkSettings} />
    ),
    connect: idle && ready && state === "Disconnected" && (
      <Action title="Quick Connect" icon={Icon.Power} onAction={() => runGuarded(() => requestConnection("connect"))} />
    ),
    reconnect: idle && canReconnect && (
      <Action title="Reconnect" icon={Icon.Repeat} onAction={() => runGuarded(() => requestConnection("reconnect"))} />
    ),
    disconnect: idle && !pending && (state === "Connected" || state === "Dropped") && (
      <Action
        title="Disconnect"
        icon={Icon.Power}
        onAction={() =>
          runGuarded(async () => {
            const route = state === "Connected" ? { secureCore: status?.secureCore, motionId: Date.now() } : undefined;
            setRequest(undefined);
            setLeft(undefined);
            await changeConnection("disconnect", {
              onRequest: () => filter.onSearchTextChange(""),
              refresh: async (verified) => {
                // Prepare the withdrawal before the new state renders, so there's no flash.
                if (verified?.state === "Disconnected") setLeft(route);
                const after = await revalidate();
                if (after.status?.state !== "Disconnected") setLeft(undefined);
                return after.status;
              },
            });
          })
        }
      />
    ),
    search: idle && ready && (state === "Connected" || state === "Disconnected") && (
      <Action.Push
        title="Search Servers"
        icon={Icon.Globe}
        target={<ServerBrowser navigationTitle="Search Servers" />}
        onPush={settle}
        onPop={() => void revalidate()}
      />
    ),
    secureCore: idle && ready && (state === "Connected" || state === "Disconnected") && (
      <Action.Push
        title="Secure Core"
        icon={Icon.Link}
        target={<ServerBrowser secureCore navigationTitle="Secure Core" />}
        onPush={settle}
        onPop={() => void revalidate()}
      />
    ),
    netShield: idle && ready && (state === "Connected" || state === "Disconnected") && (
      <Action.Push
        title="Manage NetShield"
        icon={Icon.Shield}
        target={<NetShieldSettings navigationTitle="Manage NetShield" />}
        onPush={settle}
        onPop={() => void revalidate()}
      />
    ),
    privacy: idle && data && (
      <Action.Push
        title="Setup and Privacy"
        icon={Icon.Book}
        target={<Setup report={data} />}
        onPush={settle}
        onPop={() => queueMicrotask(() => void revalidate())}
      />
    ),
    setup: idle && canSetUp && <Action {...setupAction("connection-status")} icon={Icon.Book} />,
    review: idle && canReview && (
      <Action
        title="Review Interrupted Change"
        icon={Icon.Lock}
        style={Action.Style.Destructive}
        onAction={() =>
          runGuarded(async () => {
            if (
              !(await confirmAlert({
                title: "Clear the VPN Change Lock?",
                message:
                  "Continue only after the CLI finishes and you’ve checked your VPN and DNS settings.\n\nRaycast checks for an active lock and running VPN processes before clearing the lock. It won’t change network settings or retry the command.",
                icon: attention,
                primaryAction: { title: "Check and Clear Lock", style: Alert.ActionStyle.Destructive },
              }))
            )
              return;
            const cleared = await clearInterruptedChange(environment.supportPath, () => readStatus());
            await revalidate();
            await showToast(
              cleared
                ? { style: Toast.Style.Success, title: "VPN change lock cleared" }
                : {
                    style: Toast.Style.Failure,
                    title: "Couldn’t clear the change lock",
                    message: "Wait for the CLI, then press ⌘R.",
                  },
            );
          })
        }
      />
    ),
    locate: pending && !status && <Action.ShowInFinder title="Locate Change Lock" path={pending} />,
    copyIP: idle && status?.ip && (
      <Action.CopyToClipboard title="Copy IP" content={status.ip} concealed shortcut={Keyboard.Shortcut.Common.Copy} />
    ),
  };
  type Name = keyof typeof actions;

  // Raycast assigns ↵ and ⌘↵ to the first two actions.
  function nextActions(): Name[] {
    if (!idle) return [];
    // Raycast’s guidelines keep destructive actions out of the first two. Review follows them.
    if (pending) return ["refresh", status ? "privacy" : "locate"];
    if (state === "Connecting") return ["refresh"];
    if (state === "Dropped") return canReconnect ? ["reconnect", "disconnect"] : ["disconnect", "refresh"];
    if (state === "Connected") {
      if (helperIssue) return ["privacy", "disconnect"];
      // Keep a repeated Return from dropping a new tunnel.
      return [appIssue ? "refresh" : "search", "disconnect"];
    }
    if (state === "Disconnected") {
      if (plan) return ["restore", "refresh"];
      if (helperIssue) return ["setup", "refresh"];
      if (appIssue) return ["refresh", "setup"];
      return canOpenNetwork ? ["network", "refresh"] : checkDNS ? ["refresh", "connect"] : ["connect", "search"];
    }
    return ["refresh", "setup"];
  }
  const next = nextActions();
  const section = (names: Name[], title?: string) => {
    const shown = names.filter((name) => actions[name]);
    return shown.length ? (
      <ActionPanel.Section title={title}>
        {shown.map((name) => (
          <Fragment key={name}>{actions[name]}</Fragment>
        ))}
      </ActionPanel.Section>
    ) : null;
  };
  // A row can lead with its own action. The last default action, such as Disconnect, keeps ⌘↵.
  const panel = (own?: Name) => {
    if (!idle) return undefined;
    const first = own && actions[own] ? [...new Set([own, ...[...next].reverse()])].slice(0, 2) : next;
    const rest = (names: Name[], title: string) =>
      section(
        names.filter((name) => !first.includes(name)),
        title,
      );
    return (
      <ActionPanel>
        {section(first)}
        {rest(["connect", "reconnect", "search", "secureCore", "disconnect"], "Connection")}
        <ActionPanel.Section title="Favorites">
          <Action title="Open Favorites" icon={Icon.StarFilled} onAction={() => openCommand("favorites")} />
          {favorites &&
            currentFavorites(status).map((item) => (
              <FavoriteAction
                key={favoriteId(item)}
                item={item}
                saved={favorites.find((f) => favoriteId(f) === favoriteId(item))}
                label={
                  item.server
                    ? "Current Server"
                    : item.entry
                      ? "Current Route"
                      : item.city
                        ? "Current City"
                        : "Current Country"
                }
                shortcut={!!item.server}
              />
            ))}
        </ActionPanel.Section>
        {rest(["restore", "netShield", "network", "privacy", "setup"], "Settings")}
        {rest(["refresh", "copyIP", "review", "locate"], "Status")}
      </ActionPanel>
    );
  };

  const connecting = !!request && !request.done && busy;
  const requested = connecting && (request.kind === "reconnect" ? "Reconnect" : "Quick Connect");
  const drawing = (focus?: RouteFocus) =>
    drawRoute({
      ...status,
      state: connecting ? "Connecting" : checking ? "Loading" : (state ?? "Unknown"),
      // Reconnect asks for the same server, so its route stays in place. Quick Connect’s isn’t known yet.
      ...(connecting && request.kind === "connect" && { city: undefined, country: undefined, entry: undefined }),
      version: data?.version,
      arrived: !!request?.done,
      motionId: request?.motionId ?? left?.motionId,
      ...(state === "Disconnected" && left && { left: true, secureCore: left.secureCore }),
      focus,
    });
  const Label = List.Item.Detail.Metadata.Label;
  const detail = (focus: RouteFocus, rows: React.ReactNode) => (
    <List.Item.Detail
      markdown={drawing(focus)}
      metadata={<List.Item.Detail.Metadata>{rows}</List.Item.Detail.Metadata>}
    />
  );
  const netShield = data?.netShield;
  const serverSummary = [
    status?.server,
    state === "Dropped" ? status?.entry && `via ${status.entry}` : status?.load !== undefined && `${status.load}% load`,
    state !== "Dropped" && status?.p2p !== undefined && (status.p2p ? "P2P" : "No P2P"),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <List
      {...filter}
      isLoading={isLoading || busy}
      isShowingDetail
      searchBarPlaceholder="Search connection details…"
      onSelectionChange={(id) => {
        if (id === selected.current) return;
        if (selected.current) settle();
        selected.current = id ?? undefined;
      }}
    >
      {!checking && !!filter.searchText && (
        <NoMatches
          title="No Matching Details"
          description="Search by connection state, location, server, or setting."
          onClear={() => filter.onSearchTextChange("")}
        >
          {actions.refresh}
        </NoMatches>
      )}
      {notices.length > 0 && (
        <List.Section title="Needs Attention">
          {notices.map(({ title, text, action }) => (
            <List.Item
              key={title}
              id={title}
              title={title}
              icon={attention}
              detail={<List.Item.Detail markdown={`### ${title}\n\n${text}`} />}
              actions={panel(action)}
            />
          ))}
        </List.Section>
      )}
      <List.Section title="Connection">
        <List.Item
          id={checking ? "checking" : "main"}
          title={
            (requested && "Connection Requested") ||
            place ||
            (checking
              ? heading
              : ({ Disconnected: "No Active Tunnel", Connecting: "Finding a Server" }[state as string] ?? heading))
          }
          keywords={[heading, location, status?.server, status?.entry, "status"].filter((word) => word !== undefined)}
          icon={checking || connecting ? appearance.Connecting : state ? appearance[state] : Icon.QuestionMarkCircle}
          detail={
            <List.Item.Detail
              markdown={
                checking || status ? drawing() : (data?.error ?? "Couldn’t check the connection. Refresh to try again.")
              }
              metadata={
                // Raycast crops the text above a metadata table to about half the pane.
                // Keep routine status in the table so the drawing stands alone.
                status && (
                  <List.Item.Detail.Metadata>
                    {requested ? (
                      <Label title="Request" text={requested} icon={appearance.Connecting} />
                    ) : (
                      <Label title="CLI Status" text={heading} icon={state && appearance[state]} />
                    )}
                    {requested === "Reconnect" && status.server && (
                      <Label title="Requested Server" text={status.server} />
                    )}
                    {!requested && serverSummary && (
                      <Label title={state === "Dropped" ? "Last Server" : "Server"} text={serverSummary} />
                    )}
                    {!requested &&
                      state === "Dropped" &&
                      !pending &&
                      (recovery ? (
                        <Label title="Reconnect" text={recovery} />
                      ) : (
                        <Label title="Recovery" text="Reconnect or disconnect" />
                      ))}
                    {!requested && status.ip && <Label title="Public IP" text={status.ip} />}
                    {netShield && <Label title="NetShield Setting" text={netShield} />}
                  </List.Item.Detail.Metadata>
                )
              }
            />
          }
          actions={panel()}
        />
        {status?.secureCore !== undefined && (
          <List.Item
            id="secureCore"
            title="Secure Core"
            icon={tint(Icon.Link)}
            detail={detail(
              "secureCore",
              <>
                <Label title="Secure Core" text={status.secureCore ? "On" : "Off"} />
                {status.secureCore && <Label title="Entry" text={status.entry ?? "Unknown"} />}
                <Label title={state === "Dropped" ? "Last Exit" : "Exit"} text={status.country ?? "Unknown"} />
              </>,
            )}
            actions={panel("secureCore")}
          />
        )}
        {status?.load !== undefined && (
          <List.Item
            id="load"
            title="Server Load"
            icon={loadIcon(status.load)}
            detail={detail(
              "load",
              <>
                <Label title="Cached Load" text={`${status.load}%`} icon={loadIcon(status.load)} />
                {status.server && <Label title="Server" text={status.server} />}
              </>,
            )}
            actions={panel()}
          />
        )}
      </List.Section>
      {status && (status.ip || netShield) && (
        <List.Section title="Protection">
          {status.ip && (
            <List.Item
              id="ip"
              title="Public IP"
              icon={tint(Icon.Globe)}
              detail={detail("ip", <Label title="Public IP from CLI" text={status.ip} />)}
              actions={panel("copyIP")}
            />
          )}
          {netShield && (
            <List.Item
              id="netShield"
              title="NetShield"
              keywords={netShield.split(/\W+/)}
              icon={status.level === 0 ? Icon.Power : tint(Icon.Shield)}
              detail={detail(
                status.level === 0 ? "main" : "netShield",
                <>
                  <Label title="Saved Level" text={netShield} />
                  {status.level !== 0 && <Label title="Filtering" text="Not verified" />}
                </>,
              )}
              actions={panel("netShield")}
            />
          )}
        </List.Section>
      )}
      {status && (
        <List.Section title="Client">
          <List.Item
            id="client"
            title="Proton VPN CLI"
            keywords={["setup", "privacy", "crash", "reporting", "version", "helper"]}
            icon={Icon.Terminal}
            detail={detail(
              "client",
              <>
                <Label title="Unofficial CLI" text={data?.version ?? "Unknown"} />
                <Label
                  title="Crash Reporting"
                  text={status.reports === false ? "Off" : status.reports === true ? "On" : "Unknown"}
                />
                <Label title={state === "Disconnected" ? "Other VPNs" : "Traffic Flow"} text="Not checked" />
              </>,
            )}
            actions={panel("privacy")}
          />
        </List.Section>
      )}
    </List>
  );
}
