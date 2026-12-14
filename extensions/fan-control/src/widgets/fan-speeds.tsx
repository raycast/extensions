import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Icon,
  LaunchType,
  Toast,
  Widget,
  launchCommand,
  showToast,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import {
  DaemonNotRunningError,
  Fan,
  INSTALL_DAEMON_COMMAND,
  INSTALL_SMCTL_COMMAND,
  SmctlNotFoundError,
  describeFanGauge,
  describeToggle,
  getFanSnapshot,
  toggleFanProfile,
} from "../lib/smctl";

/** A widget card shows at most twelve gauges. */
const MAX_FANS = 12;
/** While the card is visible, the widget keeps running: refresh it live. */
const VISIBLE_REFRESH_MS = 5_000;

type LoadResult =
  | { ok: true; fans: Fan[] }
  | { ok: false; missingSmctl: boolean; message: string };

/**
 * Reads the fans. A failure is returned, not thrown: an automatic widget run
 * cannot show a toast, so the card shows it as its empty state.
 */
async function loadFans(): Promise<LoadResult> {
  try {
    const { fans } = await getFanSnapshot();
    return { ok: true, fans: fans.slice(0, MAX_FANS) };
  } catch (error) {
    return {
      ok: false,
      missingSmctl: error instanceof SmctlNotFoundError,
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

function openControlFans(): Promise<void> {
  return launchCommand({ name: "fans", type: LaunchType.UserInitiated });
}

export default function FanSpeedsWidget() {
  const { data, isLoading, revalidate } = useCachedPromise(loadFans, [], {
    keepPreviousData: true,
  });

  useEffect(() => {
    const id = setInterval(revalidate, VISIBLE_REFRESH_MS);
    return () => clearInterval(id);
  }, [revalidate]);

  const fans = data?.ok ? data.fans : [];
  const toggle = fans.length > 0 ? describeToggle(fans, "full") : undefined;

  async function toggleFans(): Promise<void> {
    try {
      const state = await toggleFanProfile("full");
      await showToast({
        style: Toast.Style.Success,
        title: `Fans: ${state.current} → ${state.next}`,
      });
    } catch (error) {
      await showFailureToast(error, {
        title: "Failed to toggle fans",
        primaryAction:
          error instanceof DaemonNotRunningError
            ? {
                title: "Copy Install Command",
                onAction: () => Clipboard.copy(INSTALL_DAEMON_COMMAND),
              }
            : undefined,
      });
    }
    revalidate();
  }

  return (
    <Widget.Gauges
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {toggle ? (
            <Action
              title={
                toggle.next === "Auto"
                  ? "Return Fans to Auto"
                  : "Set Fans to Full Speed"
              }
              icon={toggle.next === "Auto" ? Icon.Leaf : Icon.Bolt}
              onAction={toggleFans}
            />
          ) : null}
          <Action
            title="Open Control Fans"
            icon={Icon.Gauge}
            onAction={openControlFans}
          />
          {data?.ok === false && data.missingSmctl ? (
            <Action.CopyToClipboard
              title="Copy Install Command"
              content={INSTALL_SMCTL_COMMAND}
            />
          ) : null}
        </ActionPanel>
      }
    >
      {data?.ok === false ? (
        <Widget.EmptyState
          title={
            data.missingSmctl
              ? "smctl is not installed"
              : "Fan state unavailable"
          }
          subtitle={
            data.missingSmctl ? `Run: ${INSTALL_SMCTL_COMMAND}` : data.message
          }
        />
      ) : (
        <Widget.EmptyState
          title="No fans found"
          subtitle="smctl reports no fans on this Mac"
        />
      )}
      {fans.map((fan) => {
        const gauge = describeFanGauge(fan);
        return (
          <Widget.Gauges.Item
            key={gauge.id}
            title={gauge.title}
            subtitle={gauge.subtitle}
            value={gauge.value}
            fraction={gauge.fraction}
            color={gauge.isManual ? Color.Orange : Color.Green}
            tooltip={gauge.tooltip}
          />
        );
      })}
    </Widget.Gauges>
  );
}
