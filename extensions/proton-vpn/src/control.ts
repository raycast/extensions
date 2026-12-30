import { Alert, confirmAlert, environment, Icon, launchCommand, LaunchType, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import {
  ClientFailure,
  confirmedArrival,
  guardedChange,
  patienceMs,
  pendingChange,
  runClient,
  secureCoreReconnectNotice,
  type Change,
  type Operation,
} from "./changes";
import {
  beginDNS,
  checkResolverTunnel,
  dnsState,
  finishDNS,
  readDNS,
  repairPlan,
  sameDNS,
  type FinishDNSOutcome,
} from "./dns";
import { readDirectory, canSelect, type Selection } from "./servers";
import { commands, needsSetup, type SetupHint, type SetupTarget } from "./onboarding";
import { brand, warning } from "./route";
import { readStatus, type Report } from "./status";

export async function loadSetup() {
  const [report, pending] = await Promise.all([readStatus(), pendingChange(environment.supportPath)]);
  return { ...report, pending };
}

export async function openCommand(
  name: SetupTarget | "setup-proton-vpn",
  context?: { returnTo: SetupTarget; hint?: SetupHint },
) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch {
    const title = name === "setup-proton-vpn" ? "Set up Proton VPN" : commands[name];
    const message = "Make sure it’s enabled in Raycast Settings.";
    await showFailureToast(new Error(message), { title: "Couldn’t open " + title }).catch(() => undefined);
  }
}

export const openStatus = () => openCommand("connection-status");

export function setupAction(returnTo: SetupTarget, hint?: SetupHint) {
  return { title: "Set up Proton VPN", onAction: () => openCommand("setup-proton-vpn", { returnTo, hint }) };
}

// A toast can outlive its command and cover the next view’s primary action.
export function recoveryAction(
  destination = { title: "Open Connection Status", onAction: openStatus },
): Toast.ActionOptions {
  return {
    title: destination.title,
    onAction: async (toast) => {
      await toast.hide().catch(() => undefined);
      await destination.onAction();
    },
  };
}

const progress = {
  connect: "Connecting to Proton VPN…",
  disconnect: "Disconnecting Proton VPN…",
};
const keepOpen = "Keep Raycast open.";
const restoreDNS = "Restore DNS within 1 hour of disconnecting.";

function samePreflight(a: Report, b: Report) {
  return (
    a.executable === b.executable &&
    a.officialApp === b.officialApp &&
    (["state", "session", "server", "country", "city", "secureCore", "entry", "helper", "free"] as const).every(
      (field) => a.status?.[field] === b.status?.[field],
    )
  );
}

type ChangeView = {
  // Start the drawing only after checks and confirmations have passed.
  onRequest: () => void;
  refresh: (verified: Report["status"]) => Promise<Report["status"]>;
};

type FavoriteCheck = (executable: string) => Promise<boolean>;
type Request = Exclude<Change["kind"], "select"> | Selection;

// A stalled CLI must not hold a view forever. Release it, but keep the work and its lock alive so a late
// result is still verified and announced. A no-view command stays open instead, because ending it could
// break the running CLI.
export async function changeConnection(request: Request, view?: ChangeView, favorite?: FavoriteCheck) {
  if (!view) return runChange(request, undefined, undefined, favorite);
  let release = () => {};
  const stalled = new Promise<false>((resolve) => {
    release = () => resolve(false);
  });
  return Promise.race([runChange(request, view, release, favorite), stalled]);
}

async function runChange(request: Request, view?: ChangeView, release?: () => void, favorite?: FavoriteCheck) {
  const change: Change =
    typeof request === "object"
      ? { kind: "select", destination: request }
      : request === "connect"
        ? { kind: request, destination: { secureCore: false } }
        : { kind: request };
  const { kind } = change;
  const core = change.kind === "select" && change.destination.secureCore ? change.destination : undefined;
  const inStatus = view && kind !== "select";
  const checkStatus = inStatus ? "Press ⌘R to check again." : "Check Connection Status.";
  const checkDNS = inStatus ? "Press ⌘R to recheck DNS." : "Check DNS in Connection Status.";
  const statusAction = inStatus ? undefined : recoveryAction();
  let toast: Toast | undefined;
  try {
    toast = await showToast({
      style: Toast.Style.Animated,
      title: "Checking Proton VPN…",
      message: keepOpen,
    });
    let latest: Report = {};
    let attempted: Operation["kind"] | undefined;
    let failure: string | undefined;
    let hint: SetupHint | undefined;
    let baseline: string | undefined;
    let dnsOutcome: FinishDNSOutcome;
    let review:
      | {
          services: Awaited<ReturnType<typeof readDNS>>;
          kind: Operation["kind"];
          before: Report;
          reason: string;
          dnsRisk: boolean;
        }
      | undefined;
    const readCurrent = async () => {
      // Only preflight reads need the plan hint; post-CLI readback never checks it.
      const mode = kind === "reconnect" && !attempted ? "plan" : undefined;
      latest = await readStatus(undefined, mode);
      return latest;
    };
    const attempt = () =>
      guardedChange(
        environment.supportPath,
        change,
        readCurrent,
        async (before, operation, lockFD) => {
          const { executable, status } = before;
          if (!executable) throw new Error("Missing client");
          let services: Awaited<ReturnType<typeof readDNS>>;
          if (operation.kind === "select") {
            const [current, dnsServices] = await Promise.all([
              readDirectory(executable, operation.destination.secureCore, undefined, environment.supportPath).catch(
                () => undefined,
              ),
              readDNS(),
            ]);
            if (!current || !canSelect(current, operation.destination)) return "unavailable";
            if (
              favorite &&
              ((operation.destination.server && current.duplicateServers.has(operation.destination.server)) ||
                !(await favorite(executable)))
            )
              return "unavailable";
            services = dnsServices;
          } else {
            services = await readDNS();
          }
          if (review) {
            // An answer to a Connect prompt must never authorize a Toggle in the other direction.
            const prior = review.before;
            if (!sameDNS(review.services, services) || operation.kind !== review.kind || !samePreflight(prior, before))
              return "changed";
          } else {
            const dns = dnsState(services);
            const switching = operation.kind === "select" && status?.state === "Connected";
            const warnings: string[] = [];
            let dnsRisk = false;
            if (core) {
              warnings.push(
                `${core.entry} → ${core.country}\nInitial server: ${core.server}`,
                secureCoreReconnectNotice(before.version),
              );
            } else if (switching) {
              const next = operation.destination;
              warnings.push(
                [next.city, next.country].filter(Boolean).join(", ") +
                  (next.server ? "\nServer: " + next.server : "") +
                  (status.secureCore ? "\nYou’ll leave Secure Core." : ""),
              );
            }
            if (switching)
              warnings.push(
                "Switching can interrupt traffic. Proton DNS may stay set after you disconnect, preventing websites from loading.",
              );
            if (dns === "mixed" || dns === "unknown" || (dns === "present" && status?.state !== "Connected")) {
              dnsRisk = true;
              const reason =
                dns === "unknown"
                  ? "DNS settings couldn’t be verified."
                  : dns === "mixed"
                    ? "A DNS list includes both Proton and other DNS servers."
                    : "Proton DNS is still set without a confirmed CLI connection.";
              warnings.push(
                reason +
                  " The CLI clears the entire DNS list for each service that includes its tunnel address. This can affect Wi-Fi, Tailscale, or other VPNs.",
              );
            }
            if (warnings.length) {
              review = { kind: operation.kind, before, services, reason: warnings.join("\n\n"), dnsRisk };
              return "review";
            }
          }
          // Recheck provenance (via findClient inside readCurrent) and tunnel state after slow directory/DNS reads.
          const fresh = await readCurrent();
          if (!samePreflight(before, fresh)) return "changed";

          baseline = await beginDNS(environment.supportPath, before, services, operation.kind === "disconnect");
          attempted = operation.kind;
          view?.onRequest();
          toast!.title =
            operation.kind === "select"
              ? `Connecting to ${operation.destination.server || operation.destination.city || operation.destination.country}…`
              : operation.kind === "reconnect"
                ? `Reconnecting to ${operation.destination.server}…`
                : progress[operation.kind];
          const slow = setTimeout(() => {
            if (toast) toast.message = "Still waiting for the CLI. Keep Raycast open.";
          }, 20000);
          const stalled = setTimeout(() => {
            if (toast) {
              toast.style = Toast.Style.Failure;
              toast.title = "The CLI hasn’t responded";
              toast.message = "Don’t retry. Keep Raycast open.";
            }
            // Show the pending change before handing the view back.
            void view
              ?.refresh(undefined)
              .catch(() => undefined)
              .finally(release);
          }, patienceMs);
          try {
            await runClient(
              executable,
              operation.kind,
              operation.kind === "select"
                ? operation.destination
                : operation.kind === "reconnect"
                  ? operation.destination.server
                  : undefined,
              lockFD,
            );
          } catch (error) {
            if (error instanceof ClientFailure) {
              failure = error.message;
              hint = error.hint;
            }
            throw error;
          } finally {
            clearTimeout(slow);
            clearTimeout(stalled);
            toast!.style = Toast.Style.Animated;
            toast!.title =
              operation.kind === "disconnect"
                ? "Checking VPN status…"
                : operation.kind === "reconnect"
                  ? "Verifying the new session…"
                  : "Verifying the VPN route…";
            toast!.message = keepOpen;
          }
        },
        async (after) => {
          if (attempted === "disconnect" && toast) toast.title = "Checking DNS restoration…";
          const outcome = await finishDNS(environment.supportPath, baseline, after);
          dnsOutcome = outcome;
          return outcome === "tunnel" ? "dns" : outcome;
        },
        {
          onUnchanged: async () => {
            const services = await readDNS();
            const state = dnsState(services);
            if (state === "present" || state === "mixed") {
              const tunnel = await checkResolverTunnel();
              if (tunnel === "active") {
                dnsOutcome = "tunnel";
                return "dns";
              }
              if (
                tunnel === "clear" &&
                latest.officialApp === false &&
                (await repairPlan(environment.supportPath, services, Date.now, async () => tunnel))
              ) {
                dnsOutcome = "repair";
                return "repair";
              }
              dnsOutcome = "dns";
              return "dns";
            }
            if (state !== "absent") {
              dnsOutcome = "dns";
              return "dns";
            }
          },
          afterFailure: async (before, after) => {
            if (after.status?.state === "Disconnected") {
              if (toast) toast.title = "Checking DNS restoration…";
              const outcome = await finishDNS(environment.supportPath, baseline, after);
              dnsOutcome = outcome;
              return outcome === "tunnel" ? "dns" : outcome;
            }
            // If the exact original verified session survived a failed command, restore its baseline record.
            if (
              after.status?.state === "Connected" &&
              baseline &&
              before.status?.session &&
              after.status.session === before.status.session &&
              after.status.server === before.status.server &&
              after.status.secureCore === before.status.secureCore
            ) {
              await finishDNS(environment.supportPath, baseline, after);
            }
          },
        },
      );
    let result = await attempt();
    if (result === "review" && review) {
      const switching = review.kind === "select" && review.before.status?.state === "Connected";
      const action = {
        select: switching ? "Switch" : "Connect",
        connect: "Connect",
        disconnect: "Disconnect",
        reconnect: "Reconnect",
      }[review.kind];
      let proceed = false;
      await toast.hide().catch(() => undefined);
      try {
        proceed = await confirmAlert({
          title: core
            ? switching
              ? "Switch Secure Core Route?"
              : "Connect Through Secure Core?"
            : switching
              ? "Switch VPN Location?"
              : "Allow CLI to Reset DNS?",
          message: review.reason,
          icon: review.dnsRisk
            ? { source: Icon.ExclamationMark, tintColor: warning }
            : { source: core ? Icon.Link : Icon.Globe, tintColor: brand },
          primaryAction: {
            // Only a DNS reset needs permission. Otherwise name the change itself.
            title: review.dnsRisk ? "Allow and " + action : action,
            style: review.dnsRisk ? Alert.ActionStyle.Destructive : Alert.ActionStyle.Default,
          },
        });
      } catch {
        await showFailureToast(new Error("Nothing was changed. Try again."), {
          title: "Couldn’t ask for confirmation",
        }).catch(() => undefined);
        return false;
      }
      if (!proceed) return false;
      toast = await showToast({ style: Toast.Style.Animated, title: "Rechecking Proton VPN…", message: keepOpen });
      result = await attempt();
    }

    const status = latest.status;
    // A watcher can replace the tunnel between the locked readback and the view's own read.
    // Wait for that read before showing a success toast or playing the arrival.
    const verified =
      result === "confirmed" || result === "dns" || result === "repair" || (result === "unchanged" && kind === "select")
        ? status
        : undefined;
    const displayed = await view?.refresh(verified);
    const entry = status?.secureCore ? status.entry : undefined;
    const location =
      entry && status?.country
        ? `${entry} → ${status.country}`
        : [status?.city, status?.country].filter(Boolean).join(", ");
    // Use the city for long routes so the exact server stays visible in the footer.
    const shortPlace = entry && status?.city ? `${entry} → ${status.city}` : status?.city;
    const destination =
      [status?.server && location.length > 30 ? shortPlace : location, status?.server].filter(Boolean).join(" · ") ||
      "Destination unavailable";
    const finish = async (title: string, message?: string, success = false) => {
      let primaryAction: Toast.ActionOptions | undefined;
      if (!success) {
        const returnTo = {
          connect: "quick-connect",
          disconnect: "disconnect",
          reconnect: "reconnect",
          toggle: "toggle-vpn",
          select: favorite ? "favorites" : core ? "secure-core" : "search-servers",
        } as const;
        const setup =
          !attempted &&
          (result === "blocked" || result === "unverified") &&
          (needsSetup(latest) || latest.error || (latest.status && latest.officialApp !== false));
        primaryAction = hint || setup ? recoveryAction(setupAction(returnTo[kind], hint)) : statusAction;
      }
      // No-view commands can exit before a queued mutation to the progress toast reaches Raycast.
      await showToast({
        title,
        message,
        style: success ? Toast.Style.Success : Toast.Style.Failure,
        primaryAction,
      }).catch(() => undefined);
      return success && result === "confirmed";
    };

    if (
      view &&
      verified &&
      (verified.state === "Disconnected" ? displayed?.state !== "Disconnected" : !confirmedArrival(verified, displayed))
    )
      return finish(displayed?.state ? "VPN state changed" : "VPN status unverified", checkStatus);
    if (result === "busy") return finish("VPN change pending", checkStatus);
    if (result === "changed") return finish("VPN state changed", checkStatus);
    if (result === "unavailable")
      return finish(
        "Couldn’t confirm availability",
        favorite ? "Refresh Favorites." : core ? "Refresh Secure Core." : "Refresh Search Servers.",
      );
    if (result === "unchanged" && kind === "select") return finish("Already at this location", destination, true);
    if (result === "unchanged-repair") return finish("Proton DNS still set", restoreDNS);
    if (result === "unchanged-dns")
      return dnsOutcome === "tunnel"
        ? finish("Another VPN may use Proton DNS", checkDNS)
        : finish("Already disconnected", checkDNS);
    if (result === "unchanged") return finish("Already disconnected", undefined, true);
    if (result === "failed-repair") return finish("Command failed · Proton DNS still set", restoreDNS);
    if (result === "failed-dns")
      return dnsOutcome === "tunnel"
        ? finish("Command failed · Check DNS", "Another VPN may use Proton DNS.")
        : finish("VPN command failed", checkDNS);
    if (result === "repair") return finish("Disconnected · Proton DNS still set", restoreDNS);
    if (result === "dns")
      return dnsOutcome === "tunnel"
        ? finish("Disconnected · Check DNS", "Another VPN may use it.")
        : finish("Disconnected", checkDNS);
    if (result === "confirmed") {
      if (core) return finish("Secure Core connected", destination, true);
      if (attempted === "reconnect") return finish("Proton VPN reconnected", destination, true);
      if (attempted === "connect" || attempted === "select") return finish("Proton VPN connected", destination, true);
      return finish("Proton VPN disconnected", undefined, true);
    }
    if (core && status?.state === "Connected") {
      if (attempted && status.secureCore === false)
        return finish("Secure Core is not active", "Regular VPN · " + (status.server ?? location));
      if (failure) return finish("Secure Core command failed", failure);
      if (result === "mismatch" && status.server && status.server !== core.server)
        return finish("Secure Core mismatch", `${status.server} instead of ${core.server}`);
      return finish("Couldn’t verify Secure Core", status.server ? `CLI reports ${status.server}.` : checkStatus);
    }
    if (attempted) {
      if (result === "mismatch") {
        if (change.kind === "select") {
          const target = change.destination;
          return finish(
            "Unexpected VPN destination",
            `${status?.server ?? destination} instead of ${target.server || target.city || target.country}`,
          );
        }
        return finish("Unexpected VPN route", destination);
      }
      const state = status?.state ?? "Unknown";
      if (failure) return finish("Failed · " + state, failure);
      if (attempted === "reconnect" && state === "Connected")
        return finish("Couldn’t verify a new session", checkStatus);
      return finish("Couldn’t verify the VPN change", `CLI status: ${state}.`);
    }
    if (latest.error) return finish("Couldn’t check Proton VPN", latest.errorSummary ?? "Check setup.");
    if (status?.state === "Connecting") return finish("Proton VPN is connecting", "Wait for it to finish.");
    if (kind === "reconnect" && status?.state === "Disconnected")
      return finish("No server to reconnect to", "Use Quick Connect.");
    if (kind === "reconnect" && status?.free === true)
      return finish("Reconnect needs a paid plan", "Disconnect before using Quick Connect.");
    if (kind === "connect" && status?.state === "Connected") return finish("Already connected", destination, true);
    if (kind !== "reconnect" && status?.state === "Dropped")
      return finish("VPN connection dropped", "Reconnect or disconnect.");
    if (latest.officialApp) return finish("Quit the official Proton VPN app first");
    if (latest.officialApp === undefined && status?.state) return finish("Couldn’t check the official Proton VPN app");
    if (kind === "reconnect" && status?.state && status.helper === "present")
      return finish(
        status.available === false ? "Server listed as unavailable" : "Can’t verify the original session or route",
        "Raycast didn’t request another server.",
      );
    if (!latest.step) return finish("Couldn’t verify Proton VPN", checkStatus);
    return finish("Setup incomplete", "Open Set up Proton VPN.");
  } catch {
    // Report Error shares the stack publicly, so never pass on the original error.
    await showFailureToast(new Error(checkStatus), {
      title: "VPN request failed",
      primaryAction: statusAction,
    }).catch(() => undefined);
    return false;
  }
}
