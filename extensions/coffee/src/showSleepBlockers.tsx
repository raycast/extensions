import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, Image, List, showToast, Toast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { getSleepBlockers, ProcessInfo, SleepBlocker, stopSleepBlocker, StopTarget } from "./sleepBlockers";
import { formatDuration, prepareUserStop, showFailure, stopCaffeinate, update } from "./utils";

const REFRESH_MS = 5000;
const ACTIVITY_MONITOR = "/System/Applications/Utilities/Activity Monitor.app";

const { Metadata } = List.Item.Detail;

function processLabel({ name, pid }: ProcessInfo): string {
  return `${name} (${pid})`;
}

function getIcon({ isCoffee, owner, category }: SleepBlocker): Image.ImageLike {
  if (isCoffee) return "logo.png";
  if (owner.appPath) return { fileIcon: owner.appPath };
  return category === "system" ? Icon.Cog : Icon.Terminal;
}

function getExpiry({ assertions }: SleepBlocker): string {
  const timeouts = assertions.map(({ timeoutSeconds }) => timeoutSeconds);
  // Sleep stays blocked until the last assertion goes.
  if (timeouts.includes(null)) return "No time limit";
  return `In ${formatDuration(Math.max(...timeouts.map(Number))) || "0s"}`;
}

function describeStop({ owner, holder }: SleepBlocker, { kind }: StopTarget) {
  if (kind === "app") {
    return {
      title: `Quit ${owner.name}`,
      message: `${owner.name} will be asked to quit. It may ask you to save your changes first.`,
    };
  }
  if (kind === "process") {
    return {
      title: `Stop ${owner.name}`,
      message: `Process ${owner.pid} will be asked to exit. Whatever it's doing will be interrupted.`,
    };
  }
  return {
    title: "Stop Caffeinate Process",
    message:
      owner.pid === holder.pid
        ? `Only caffeinate (${holder.pid}) will be stopped.`
        : `Only caffeinate (${holder.pid}) will be stopped. ${owner.name} keeps running and may start it again.`,
  };
}

function BlockerDetail({ blocker }: { blocker: SleepBlocker }) {
  const { assertions, caffeinate, holder, owner } = blocker;
  const blocks = new Set(assertions.map((assertion) => assertion.blocks));
  const reasons = [...new Set(assertions.map(({ reason }) => reason).filter(Boolean))];
  const heldSeconds = Math.max(...assertions.map((assertion) => assertion.heldSeconds));
  return (
    <List.Item.Detail
      metadata={
        <Metadata>
          <Metadata.TagList title="Keeps Awake">
            {blocks.has("system") && <Metadata.TagList.Item text="System" color={Color.Orange} />}
            {blocks.has("display") && <Metadata.TagList.Item text="Display" color={Color.Blue} />}
          </Metadata.TagList>
          {reasons.map((reason, index) => (
            <Metadata.Label key={reason} title={index === 0 ? "Reason" : ""} text={reason} />
          ))}
          <Metadata.Label title="Held For" text={formatDuration(heldSeconds) || "0s"} />
          <Metadata.Label title="Expires" text={getExpiry(blocker)} />
          <Metadata.Separator />
          {caffeinate && (
            <Metadata.Label
              title="Started By"
              text={
                caffeinate.launchedBy.length > 0
                  ? caffeinate.launchedBy.map(({ name }) => name).join(" ← ")
                  : "Unknown: launchd, or a process that has exited"
              }
            />
          )}
          {caffeinate?.command && <Metadata.Label title="Command" text={caffeinate.command} />}
          {caffeinate?.waitsFor && <Metadata.Label title="Waits For" text={processLabel(caffeinate.waitsFor)} />}
          {owner.pid !== holder.pid && <Metadata.Label title="Held Through" text={holder.name} />}
          <Metadata.Label title="PID" text={String(holder.pid)} />
          {owner.path && <Metadata.Label title="Path" text={owner.path} />}
        </Metadata>
      }
    />
  );
}

export default function Command() {
  const isSupported = process.platform !== "win32";
  const {
    isLoading,
    data: blockers,
    error,
    revalidate,
  } = useCachedPromise(getSleepBlockers, [], { execute: isSupported, onError: () => {} });

  useEffect(() => {
    if (!isSupported) return;
    const interval = setInterval(() => revalidate(), REFRESH_MS);
    return () => clearInterval(interval);
  }, [isSupported, revalidate]);

  const refresh = <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />;

  const handleDecaffeinate = async () => {
    try {
      const decision = await prepareUserStop();
      if (!decision.allowed) return;
      await stopCaffeinate({ menubar: true, status: true }, false, {
        pauseRunningSchedule: decision.pauseRunningSchedule,
      });
      await showToast({ style: Toast.Style.Success, title: "Coffee caffeination stopped" });
    } catch (error) {
      await showFailure({ style: Toast.Style.Failure, title: "Failed to decaffeinate", message: String(error) });
    }
    revalidate();
  };

  const handleStop = async (blocker: SleepBlocker, target: StopTarget) => {
    const { title, message } = describeStop(blocker, target);
    const name = target.kind === "caffeinate" ? blocker.holder.name : blocker.owner.name;
    try {
      const confirmed = await confirmAlert({
        title: `${title}?`,
        message,
        primaryAction: { title: target.kind === "app" ? "Quit" : "Stop", style: Alert.ActionStyle.Destructive },
      });
      if (!confirmed) return;
      const result = await stopSleepBlocker(target);
      await showToast({
        style: Toast.Style.Success,
        title: result === "requested" ? `Asked ${name} to quit` : `Stopped ${name}`,
      });
      // The menu bar counts external caffeinate processes.
      if (target.kind === "caffeinate") await update({ menubar: true, status: false });
    } catch (error) {
      await showFailure({
        style: Toast.Style.Failure,
        title: `Failed to stop ${name}`,
        message: error instanceof Error ? error.message : String(error),
      });
    }
    revalidate();
  };

  const renderSection = (title: string, category: SleepBlocker["category"]) => (
    <List.Section title={title}>
      {blockers
        ?.filter((blocker) => blocker.category === category)
        .map((blocker) => {
          const { caffeinate, holder, id, isCoffee, owner, stop } = blocker;
          const finderPath = owner.appPath ?? owner.path;
          return (
            <List.Item
              key={id}
              id={id}
              icon={getIcon(blocker)}
              title={owner.name}
              subtitle={isCoffee || owner.pid !== holder.pid ? `via ${holder.name}` : undefined}
              keywords={[holder.name, String(holder.pid)]}
              detail={<BlockerDetail blocker={blocker} />}
              actions={
                <ActionPanel>
                  {isCoffee && <Action title="Decaffeinate" icon={Icon.Stop} onAction={handleDecaffeinate} />}
                  {stop && (
                    <Action
                      title={describeStop(blocker, stop).title}
                      icon={Icon.Stop}
                      style={Action.Style.Destructive}
                      onAction={() => handleStop(blocker, stop)}
                    />
                  )}
                  <Action.CopyToClipboard title="Copy PID" content={String(holder.pid)} />
                  {caffeinate?.command && <Action.CopyToClipboard title="Copy Command" content={caffeinate.command} />}
                  {finderPath && <Action.ShowInFinder path={finderPath} />}
                  <Action.Open title="Open Activity Monitor" icon={Icon.LineChart} target={ACTIVITY_MONITOR} />
                  {refresh}
                </ActionPanel>
              }
            />
          );
        })}
    </List.Section>
  );

  if (!isSupported) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.ComputerChip}
          title="Not available on Windows"
          description="Coffee can list what keeps a computer awake only on macOS."
        />
      </List>
    );
  }

  if (error) {
    return (
      <List isLoading={isLoading}>
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't check what keeps your Mac awake"
          description={error.message}
          actions={<ActionPanel>{refresh}</ActionPanel>}
        />
      </List>
    );
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={Boolean(blockers?.length)}
      searchBarPlaceholder="Filter by name or PID"
    >
      {blockers?.length === 0 ? (
        <List.EmptyView
          icon={Icon.Moon}
          title="Nothing keeps your Mac awake"
          description="No process is stopping your Mac or its display from sleeping."
          actions={<ActionPanel>{refresh}</ActionPanel>}
        />
      ) : (
        <>
          {renderSection("Keeping Your Mac Awake", "blocker")}
          {renderSection("macOS", "system")}
        </>
      )}
    </List>
  );
}
