import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  launchCommand,
  LaunchType,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { getFavicon, showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import { isAutoUpdateEnabled, setAutoUpdateEnabled } from "./auto-update-setting";
import { loadLastRun, saveLastRun } from "./last-run";
import { ReleaseNotesAction } from "./release-notes";
import { checkForUpdates, findBlocker, installUpdate } from "./updates";
import { findFailure, hasFailed, installUnblocked, summarize } from "./updates/auto-update";
import { errorMessage } from "./updates/system";
import { AvailableUpdate, Blocker, CheckFailure } from "./updates/types";

type Entry = { update: AvailableUpdate; blocker: Blocker | undefined; failure: string | undefined };

const SOURCE_LABELS: Record<AvailableUpdate["source"], string> = {
  "app-store": "App Store",
  app: "App",
  homebrew: "Homebrew",
};

const BLOCKER_HINTS: Record<Blocker, List.Item.Accessory> = {
  "app-store": { text: "App Store" },
  manual: { text: "Update in app" },
  running: { text: { value: "Open right now", color: Color.Orange }, tooltip: "Updating quits and reopens the app" },
};

const UPDATE_TITLES: Record<Blocker, string> = {
  "app-store": "Update in App Store",
  manual: "Open App to Update",
  running: "Quit, Update and Reopen",
};

async function loadEntries(): Promise<{ entries: Entry[]; failures: CheckFailure[] }> {
  const [{ updates, failures }, lastRun] = await Promise.all([checkForUpdates(), loadLastRun()]);
  if (failures.length > 0) {
    await showToast({
      style: Toast.Style.Failure,
      title: `Could not check ${failures.map((failure) => failure.name).join(", ")}`,
      message: failures[0]?.message,
    });
  }
  const entries = await Promise.all(
    updates.map(async (update) => ({
      update,
      blocker: await findBlocker(update),
      failure: findFailure(lastRun, update)?.reason,
    })),
  );
  return { entries, failures };
}

function iconFor(update: AvailableUpdate): List.Item.Props["icon"] {
  if (update.source !== "homebrew") return { fileIcon: update.app.path };
  const appPath = update.appPaths[0];
  return appPath ? { fileIcon: appPath } : getFavicon(update.homepage, { fallback: Icon.Terminal });
}

function hintFor({ blocker, failure }: Entry, isInstalling: boolean): List.Item.Accessory[] {
  if (isInstalling) return [{ text: "Updating…" }];
  if (failure) return [{ text: { value: "Failed", color: Color.Red }, tooltip: failure }];
  return blocker ? [BLOCKER_HINTS[blocker]] : [];
}

function countApps(count: number): string {
  return count === 1 ? "1 App" : `${count} Apps`;
}

function AutoUpdateDropdown() {
  const { data: isEnabled, mutate } = usePromise(isAutoUpdateEnabled);

  async function change(value: string) {
    const enable = value === "on";
    if (isEnabled === undefined || enable === isEnabled) return;
    try {
      await mutate(
        enable ? launchCommand({ name: "auto-update", type: LaunchType.UserInitiated }) : setAutoUpdateEnabled(false),
        { optimisticUpdate: () => enable, shouldRevalidateAfter: false },
      );
    } catch (error) {
      await showFailureToast(errorMessage(error), { title: "Could not change auto-update" });
    }
  }

  return (
    <List.Dropdown tooltip="Auto-Update" value={isEnabled ? "on" : "off"} onChange={change}>
      <List.Dropdown.Item title="Auto-Update: Off" value="off" />
      <List.Dropdown.Item title="Auto-Update: On" value="on" />
    </List.Dropdown>
  );
}

export default function Command() {
  const { data, error, isLoading, revalidate } = usePromise(loadEntries);
  const [installing, setInstalling] = useState<ReadonlySet<string>>(new Set());

  const entries = data?.entries ?? [];
  const problem = error ? errorMessage(error) : data?.failures[0]?.message;
  const ready = entries.filter((entry) => !entry.blocker).map((entry) => entry.update);
  const isUpdatingAll = ready.length > 0 && ready.every((update) => installing.has(update.id));

  async function whileInstalling(updates: AvailableUpdate[], install: () => Promise<void>) {
    const ids = new Set(updates.map((update) => update.id));
    setInstalling((current) => new Set([...current, ...ids]));
    try {
      await install();
      await revalidate();
    } finally {
      setInstalling((current) => new Set([...current].filter((id) => !ids.has(id))));
    }
  }

  async function updateOne({ update, blocker }: Entry) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Updating ${update.name}` });
    try {
      await whileInstalling([update], async () => {
        const outcome = await installUpdate(update, blocker === "running" ? "quit" : "skip");
        if (outcome === "opened") {
          await toast.hide();
        } else if (outcome === "skipped") {
          toast.style = Toast.Style.Failure;
          toast.title = `${update.name} was opened in the meantime`;
        } else {
          toast.style = Toast.Style.Success;
          toast.title = `${update.name} is now ${update.newVersion}`;
        }
      });
    } catch (error) {
      await toast.hide();
      await showFailureToast(errorMessage(error), { title: `Could not update ${update.name}` });
    }
  }

  async function updateAll() {
    const pending = ready.filter((update) => !installing.has(update.id));
    const toast = await showToast({ style: Toast.Style.Animated, title: `Updating ${countApps(pending.length)}` });
    await whileInstalling(pending, async () => {
      const run = await installUnblocked(pending, (update) => {
        toast.title = `Updating ${update.name}`;
        toast.message = `${pending.indexOf(update) + 1} of ${pending.length}`;
      });
      await saveLastRun(run);
      toast.style = hasFailed(run) ? Toast.Style.Failure : Toast.Style.Success;
      toast.title = summarize(run);
      toast.message = undefined;
    });
  }

  const checkAgain = (
    <Action
      title="Check Again"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={isLoading ? "Checking for updates" : "Search updates"}
      searchBarAccessory={<AutoUpdateDropdown />}
    >
      {!isLoading && entries.length === 0 && (
        <List.EmptyView
          icon={problem ? Icon.Warning : Icon.CheckCircle}
          title={problem ? "Could Not Check for Updates" : "Everything Is Up to Date"}
          description={problem}
          actions={<ActionPanel>{checkAgain}</ActionPanel>}
        />
      )}
      {ready.length > 0 && (
        <List.Section>
          <List.Item
            icon="logo.png"
            title={`${isUpdatingAll ? "Updating" : "Update"} ${countApps(ready.length)}`}
            actions={
              <ActionPanel>
                {!isUpdatingAll && (
                  <Action title={`Update ${countApps(ready.length)}`} icon={Icon.Download} onAction={updateAll} />
                )}
                {checkAgain}
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      <List.Section>
        {entries.map((entry) => {
          const { update, blocker } = entry;
          const isInstalling = installing.has(update.id);
          return (
            <List.Item
              key={update.id}
              icon={iconFor(update)}
              title={update.name}
              subtitle={update.newVersion}
              keywords={[SOURCE_LABELS[update.source]]}
              accessories={hintFor(entry, isInstalling)}
              actions={
                <ActionPanel>
                  <ActionPanel.Section
                    title={`${SOURCE_LABELS[update.source]}, ${update.installedVersion} → ${update.newVersion}`}
                  >
                    {!isInstalling && (
                      <Action
                        title={blocker ? UPDATE_TITLES[blocker] : "Update"}
                        icon={Icon.Download}
                        onAction={() => updateOne(entry)}
                      />
                    )}
                    <ReleaseNotesAction update={update} />
                  </ActionPanel.Section>
                  <ActionPanel.Section>{checkAgain}</ActionPanel.Section>
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
