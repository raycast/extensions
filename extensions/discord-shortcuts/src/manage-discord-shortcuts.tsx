import { useMemo, useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  closeMainWindow,
  Color,
  confirmAlert,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import {
  Binding,
  bindingSearchHaystack,
  bindingToLaunchTarget,
  DiscordTargetKind,
  exportBindingsJson,
  normalizeNickname,
  readBindings,
  removeBinding,
  setBindingPinned,
} from "./bindings";
import { BindingForm } from "./components/binding-form";
import { ImportForm } from "./components/import-form";
import {
  buildLaunchTarget,
  detectExplicitTarget,
  dmsAppUrl,
  dmsWebUrl,
  formatTargetSummary,
  kindLabel,
  OpenMode,
  settingsAppUrl,
  settingsWebUrl,
  voiceSettingsAppUrl,
  voiceSettingsWebUrl,
} from "./discord";
import {
  getPreferredOpenMode,
  openDiscordDestination,
  openLaunchTarget,
  readEffectiveOpenMode,
  toggleOpenMode,
} from "./launcher";
import { clearRecents, readRecents, Recent, removeRecent } from "./recents";

type FilterValue = "all" | DiscordTargetKind;

const copyAppLinkShortcut: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "l" },
  Windows: { modifiers: ["ctrl", "shift"], key: "l" },
};

function iconForKind(kind: DiscordTargetKind): Icon {
  switch (kind) {
    case "dm":
      return Icon.Message;
    case "channel":
      return Icon.Hashtag;
    case "user":
      return Icon.Person;
    case "server":
      return Icon.Globe;
    case "invite":
      return Icon.AddPerson;
  }
}

function colorForKind(kind: DiscordTargetKind): Color {
  switch (kind) {
    case "dm":
      return Color.Blue;
    case "channel":
      return Color.Purple;
    case "user":
      return Color.Green;
    case "server":
      return Color.Orange;
    case "invite":
      return Color.Magenta;
  }
}

function targetKey(kind: DiscordTargetKind, target: string): string {
  return `${kind}:${target}`;
}

export default function Command() {
  const [filter, setFilter] = useState<FilterValue>("all");
  const [searchText, setSearchText] = useState("");
  const bindingsState = usePromise(readBindings);
  const recentsState = usePromise(readRecents);
  const openModeState = usePromise(readEffectiveOpenMode);

  const { browser } = getPreferenceValues<Preferences>();
  const preferredMode = openModeState.data ?? getPreferredOpenMode();
  const alternateMode: OpenMode = preferredMode === "app" ? "web" : "app";
  const alternateTitle = alternateMode === "web" ? "Open in Browser" : "Open in Discord App";
  const alternateIcon = alternateMode === "web" ? Icon.Globe : Icon.AppWindow;

  const allBindings = bindingsState.data ?? [];
  const allRecents = recentsState.data ?? [];
  const bindingsByTarget = useMemo(() => {
    const map = new Map<string, Binding>();
    for (const binding of allBindings) {
      const key = targetKey(binding.kind, binding.target);
      if (!map.has(key)) map.set(key, binding);
    }
    return map;
  }, [allBindings]);

  const bindings = filter === "all" ? allBindings : allBindings.filter((item) => item.kind === filter);
  const recents = filter === "all" ? allRecents : allRecents.filter((item) => item.kind === filter);

  const isLoading = bindingsState.isLoading || recentsState.isLoading;
  const error = bindingsState.error ?? recentsState.error;
  const hasVisibleItems = bindings.length > 0 || recents.length > 0;

  const pastedTarget = detectExplicitTarget(searchText);
  const candidateNickname = normalizeNickname(searchText);

  async function revalidate() {
    await Promise.all([bindingsState.revalidate(), recentsState.revalidate()]);
  }

  async function runUpdate(update: () => Promise<void>, failureTitle: string): Promise<boolean> {
    try {
      await update();
      return true;
    } catch (caught) {
      await showFailureToast(caught, { title: failureTitle });
      return false;
    } finally {
      // A rename or bulk removal may have changed storage even on failure.
      await revalidate();
    }
  }

  async function exportShortcuts() {
    if (allBindings.length === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No Shortcuts to Export",
        message: "Add at least one nickname first.",
      });
      return;
    }

    try {
      await Clipboard.copy(exportBindingsJson(allBindings));
      await showToast({
        style: Toast.Style.Success,
        title: "Shortcuts Exported",
        message: `Copied ${allBindings.length} shortcut${allBindings.length === 1 ? "" : "s"} to clipboard.`,
      });
    } catch (caught) {
      await showFailureToast(caught, { title: "Could Not Export Shortcuts" });
    }
  }

  async function handleToggleOpenMode() {
    let next: OpenMode;
    try {
      next = await toggleOpenMode();
    } catch (caught) {
      await showFailureToast(caught, { title: "Could Not Switch Open Mode" });
      return;
    }
    await openModeState.revalidate();
    await showToast({
      style: Toast.Style.Success,
      title: next === "app" ? "Switched to Discord App" : "Switched to Web Browser",
      message: next === "app" ? "Links now open via discord://." : "Links now open in your browser.",
    });
  }

  const toggleModeAction = (
    <Action
      title={preferredMode === "app" ? "Switch to Web Browser" : "Switch to Discord App"}
      icon={Icon.Switch}
      shortcut={{
        macOS: { modifiers: ["cmd", "shift"], key: "m" },
        Windows: { modifiers: ["ctrl", "shift"], key: "m" },
      }}
      onAction={handleToggleOpenMode}
    />
  );

  const openPreferencesAction = (
    <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
  );

  const addNicknameAction = (
    <Action.Push
      title="Add Nickname"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<BindingForm mode="add" defaultKind={filter === "all" ? "dm" : filter} onSave={revalidate} />}
    />
  );

  const exportAction = <Action title="Export Shortcuts as JSON" icon={Icon.Upload} onAction={exportShortcuts} />;

  const importAction = (
    <Action.Push
      title="Import Shortcuts from JSON"
      icon={Icon.Download}
      target={<ImportForm onImport={revalidate} />}
    />
  );

  function openDestination(appUrl: string, webUrl: string, modeOverride?: OpenMode) {
    return async () => {
      if (await openDiscordDestination(appUrl, webUrl, modeOverride)) {
        await closeMainWindow();
      }
    };
  }

  async function confirmRemoveBinding(binding: Binding) {
    const confirmed = await confirmAlert({
      title: binding.pinned ? "Remove Pinned Shortcut?" : "Remove Shortcut?",
      message: `Remove "${binding.nickname}" (${binding.note ?? formatTargetSummary(binding.kind, binding.target)}) from your saved Discord shortcuts?`,
      icon: Icon.Trash,
      primaryAction: {
        title: "Remove Shortcut",
        style: Alert.ActionStyle.Destructive,
      },
      dismissAction: {
        title: "Cancel",
        style: Alert.ActionStyle.Cancel,
      },
    });
    if (!confirmed) return;
    if (await runUpdate(() => removeBinding(binding.nickname), "Could Not Remove Nickname")) {
      await showToast({
        style: Toast.Style.Success,
        title: "Removed Shortcut",
        message: binding.nickname,
      });
    }
  }

  async function confirmRemoveRecent(recent: Recent, matchedBinding?: Binding) {
    const label = matchedBinding?.nickname ?? formatTargetSummary(recent.kind, recent.target);
    const confirmed = await confirmAlert({
      title: "Remove Recent Chat?",
      message: `Remove "${label}" from recent Discord chats?`,
      icon: Icon.Trash,
      primaryAction: {
        title: "Remove",
        style: Alert.ActionStyle.Destructive,
      },
      dismissAction: {
        title: "Cancel",
        style: Alert.ActionStyle.Cancel,
      },
    });
    if (!confirmed) return;
    if (await runUpdate(() => removeRecent(recent.kind, recent.target), "Could Not Update Recents")) {
      await showToast({
        style: Toast.Style.Success,
        title: "Removed from Recents",
      });
    }
  }

  async function confirmClearRecents() {
    const confirmed = await confirmAlert({
      title: "Clear Recents?",
      message: "Remove every recent Discord chat opened through this extension.",
      icon: Icon.Trash,
      primaryAction: {
        title: "Clear Recents",
        style: Alert.ActionStyle.Destructive,
      },
      dismissAction: {
        title: "Cancel",
        style: Alert.ActionStyle.Cancel,
      },
    });
    if (!confirmed) return;
    if (await runUpdate(clearRecents, "Could Not Clear Recents")) {
      await showToast({
        style: Toast.Style.Success,
        title: "Cleared Recents",
      });
    }
  }

  function bindingActions(binding: Binding) {
    const target = bindingToLaunchTarget(binding);
    return (
      <ActionPanel>
        <ActionPanel.Section>
          <Action
            title="Open Chat"
            icon={Icon.Message}
            onAction={async () => {
              if (await openLaunchTarget(target)) {
                await revalidate();
                await closeMainWindow();
              }
            }}
          />
          <Action
            title={alternateTitle}
            icon={alternateIcon}
            shortcut={Keyboard.Shortcut.Common.Open}
            onAction={async () => {
              if (await openLaunchTarget(target, alternateMode)) {
                await revalidate();
                await closeMainWindow();
              }
            }}
          />
          <Action.CopyToClipboard
            title="Copy Web Link"
            icon={Icon.Link}
            content={target.webUrl}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          <Action.CopyToClipboard
            title="Copy App Link"
            icon={Icon.AppWindow}
            content={target.appUrl}
            shortcut={copyAppLinkShortcut}
          />
          <Action.CopyToClipboard
            title="Copy Nickname"
            icon={Icon.Clipboard}
            content={binding.nickname}
            shortcut={Keyboard.Shortcut.Common.CopyName}
          />
          <Action.CopyToClipboard title="Copy Target ID" icon={Icon.Hashtag} content={binding.target} />
          <Action.CreateQuicklink
            title="Create Quicklink"
            icon={Icon.Link}
            quicklink={{
              name: `Discord: ${binding.nickname}`,
              link: preferredMode === "web" ? target.webUrl : target.appUrl,
              application: preferredMode === "web" ? browser : undefined,
            }}
          />
        </ActionPanel.Section>
        <ActionPanel.Section>
          <Action.Push
            title="Edit Nickname"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.Edit}
            target={<BindingForm mode="edit" initial={binding} onSave={revalidate} />}
          />
          <Action.Push
            title="Duplicate Nickname"
            icon={Icon.Duplicate}
            shortcut={Keyboard.Shortcut.Common.Duplicate}
            target={
              <BindingForm
                mode="add"
                seed={{
                  nickname: `${binding.nickname}-copy`,
                  kind: binding.kind,
                  target: binding.target,
                  note: binding.note,
                  tag: binding.tag,
                }}
                onSave={revalidate}
              />
            }
          />
          <Action
            title={binding.pinned ? "Unpin Nickname" : "Pin Nickname"}
            icon={binding.pinned ? Icon.PinDisabled : Icon.Pin}
            shortcut={Keyboard.Shortcut.Common.Pin}
            onAction={() =>
              runUpdate(() => setBindingPinned(binding.nickname, !binding.pinned), "Could Not Update Nickname")
            }
          />
          <Action
            title="Remove Nickname"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={() => confirmRemoveBinding(binding)}
          />
          {addNicknameAction}
        </ActionPanel.Section>
        <ActionPanel.Section>
          {toggleModeAction}
          {openPreferencesAction}
          {exportAction}
          {importAction}
          {allRecents.length > 0 && (
            <Action
              title="Clear Recents"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.RemoveAll}
              onAction={confirmClearRecents}
            />
          )}
        </ActionPanel.Section>
      </ActionPanel>
    );
  }

  function recentActions(recent: Recent, matchedBinding?: Binding) {
    const target = buildLaunchTarget(recent.kind, recent.target);
    const seedNickname =
      recent.kind === "channel"
        ? `ch-${recent.target.split("/")[1].slice(-6)}`
        : recent.kind === "invite"
          ? `invite-${recent.target.slice(0, 8).toLowerCase()}`
          : `${recent.kind}-${recent.target.slice(-6)}`;

    return (
      <ActionPanel>
        <ActionPanel.Section>
          <Action
            title="Open Chat"
            icon={Icon.Message}
            onAction={async () => {
              if (await openLaunchTarget(target)) {
                await revalidate();
                await closeMainWindow();
              }
            }}
          />
          <Action
            title={alternateTitle}
            icon={alternateIcon}
            shortcut={Keyboard.Shortcut.Common.Open}
            onAction={async () => {
              if (await openLaunchTarget(target, alternateMode)) {
                await revalidate();
                await closeMainWindow();
              }
            }}
          />
          <Action.CopyToClipboard
            title="Copy Web Link"
            icon={Icon.Link}
            content={target.webUrl}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          <Action.CopyToClipboard
            title="Copy App Link"
            icon={Icon.AppWindow}
            content={target.appUrl}
            shortcut={copyAppLinkShortcut}
          />
        </ActionPanel.Section>
        <ActionPanel.Section>
          {matchedBinding && (
            <Action.Push
              title="Edit Nickname"
              icon={Icon.Pencil}
              shortcut={Keyboard.Shortcut.Common.Edit}
              target={<BindingForm mode="edit" initial={matchedBinding} onSave={revalidate} />}
            />
          )}
          <Action.Push
            title="Save as Nickname"
            icon={Icon.Hashtag}
            shortcut={Keyboard.Shortcut.Common.Save}
            target={
              <BindingForm
                mode="add"
                seed={{
                  kind: recent.kind,
                  target: recent.target,
                  nickname: seedNickname,
                }}
                onSave={revalidate}
              />
            }
          />
          <Action
            title="Remove from Recents"
            icon={Icon.Clock}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={() => confirmRemoveRecent(recent, matchedBinding)}
          />
          {addNicknameAction}
          {toggleModeAction}
          {openPreferencesAction}
          <Action
            title="Clear Recents"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.RemoveAll}
            onAction={confirmClearRecents}
          />
        </ActionPanel.Section>
      </ActionPanel>
    );
  }

  function quickLinkActions(openTitle: string, icon: Icon, appUrl: string, webUrl: string) {
    return (
      <ActionPanel>
        <ActionPanel.Section>
          <Action title={openTitle} icon={icon} onAction={openDestination(appUrl, webUrl)} />
          <Action
            title={alternateTitle}
            icon={alternateIcon}
            shortcut={Keyboard.Shortcut.Common.Open}
            onAction={openDestination(appUrl, webUrl, alternateMode)}
          />
        </ActionPanel.Section>
        <ActionPanel.Section>
          {addNicknameAction}
          {toggleModeAction}
          {openPreferencesAction}
          {allBindings.length > 0 && exportAction}
          {importAction}
        </ActionPanel.Section>
      </ActionPanel>
    );
  }

  if (error) {
    return (
      <List isLoading={isLoading}>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could Not Load Shortcuts"
          description={error.message || "Try loading your saved Discord chats again."}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              {openPreferencesAction}
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const emptyActions = pastedTarget ? (
    <ActionPanel>
      <Action
        title="Open Pasted Link"
        icon={Icon.Message}
        onAction={async () => {
          if (await openLaunchTarget(buildLaunchTarget(pastedTarget.kind, pastedTarget.target))) {
            await revalidate();
            await closeMainWindow();
          }
        }}
      />
      <Action.Push
        title="Save Pasted Link"
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.Save}
        target={
          <BindingForm
            mode="add"
            seed={{
              kind: pastedTarget.kind,
              target: pastedTarget.target,
            }}
            onSave={revalidate}
          />
        }
      />
      {importAction}
      {toggleModeAction}
      {openPreferencesAction}
      <Action title="Open DMs & Friends" icon={Icon.Envelope} onAction={openDestination(dmsAppUrl, dmsWebUrl)} />
    </ActionPanel>
  ) : (
    <ActionPanel>
      {candidateNickname && hasVisibleItems ? (
        <Action.Push
          title="Add Nickname"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          target={
            <BindingForm
              mode="add"
              defaultKind={filter === "all" ? "dm" : filter}
              seed={{ nickname: candidateNickname }}
              onSave={revalidate}
            />
          }
        />
      ) : (
        addNicknameAction
      )}
      {importAction}
      {toggleModeAction}
      {openPreferencesAction}
      <Action title="Open DMs & Friends" icon={Icon.Envelope} onAction={openDestination(dmsAppUrl, dmsWebUrl)} />
    </ActionPanel>
  );

  return (
    <List
      isLoading={isLoading}
      filtering={true}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search nicknames, channels, servers, invites, tags…"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter by Type"
          value={filter}
          onChange={(nextValue) => setFilter(nextValue as FilterValue)}
        >
          <List.Dropdown.Item value="all" title="All Types" />
          <List.Dropdown.Item value="dm" title="DMs & Groups" />
          <List.Dropdown.Item value="channel" title="Server Channels" />
          <List.Dropdown.Item value="user" title="Users" />
          <List.Dropdown.Item value="server" title="Servers" />
          <List.Dropdown.Item value="invite" title="Invites" />
        </List.Dropdown>
      }
    >
      {!isLoading && (
        <List.EmptyView
          icon={pastedTarget ? Icon.Link : hasVisibleItems ? Icon.MagnifyingGlass : Icon.Hashtag}
          title={
            pastedTarget
              ? `Open ${kindLabel(pastedTarget.kind)} Link`
              : hasVisibleItems
                ? "No Matching Shortcuts"
                : filter === "all"
                  ? "No Nicknames Yet"
                  : "No Shortcuts in This Category"
          }
          description={
            pastedTarget
              ? formatTargetSummary(pastedTarget.kind, pastedTarget.target)
              : hasVisibleItems
                ? undefined
                : "Add a nickname for a DM, channel, user, server, or invite, then use Open Discord Chat."
          }
          actions={emptyActions}
        />
      )}

      {!isLoading && !hasVisibleItems && !searchText.trim() && (
        <List.Item
          id="first-nickname"
          title="Add Nickname"
          subtitle="Save a shortcut to a Discord DM, channel, user, server, or invite"
          icon={Icon.Plus}
          actions={
            <ActionPanel>
              {addNicknameAction}
              {importAction}
              {toggleModeAction}
              {openPreferencesAction}
            </ActionPanel>
          }
        />
      )}

      {filter === "all" && (
        <List.Section
          title="Quick Links"
          subtitle={preferredMode === "app" ? "Opening in Discord App" : "Opening in Web Browser"}
        >
          <List.Item
            id="quick:dms"
            title="DMs & Friends"
            subtitle="@me"
            icon={Icon.Envelope}
            actions={quickLinkActions("Open DMs & Friends", Icon.Envelope, dmsAppUrl, dmsWebUrl)}
          />
          <List.Item
            id="quick:settings"
            title="Discord Settings"
            subtitle="Account & profile"
            icon={Icon.Gear}
            actions={quickLinkActions("Open Settings", Icon.Gear, settingsAppUrl, settingsWebUrl)}
          />
          <List.Item
            id="quick:voice"
            title="Voice & Video Settings"
            subtitle="Audio, mic & camera"
            icon={Icon.Microphone}
            actions={quickLinkActions(
              "Open Voice & Video Settings",
              Icon.Microphone,
              voiceSettingsAppUrl,
              voiceSettingsWebUrl,
            )}
          />
        </List.Section>
      )}

      {bindings.length > 0 && (
        <List.Section
          title="Nicknames"
          subtitle={`${bindings.length} · ${preferredMode === "app" ? "Discord App" : "Web Browser"}`}
        >
          {bindings.map((binding) => {
            const accessories: List.Item.Accessory[] = [
              {
                tag: {
                  value: kindLabel(binding.kind),
                  color: colorForKind(binding.kind),
                },
              },
            ];
            if (binding.tag) accessories.push({ tag: { value: binding.tag } });
            if (binding.pinned) {
              accessories.push({ icon: Icon.Pin, tooltip: "Pinned" });
            }

            return (
              <List.Item
                key={`binding:${binding.nickname}`}
                id={`binding:${binding.nickname}`}
                title={binding.nickname}
                subtitle={binding.note ?? formatTargetSummary(binding.kind, binding.target)}
                icon={{
                  source: iconForKind(binding.kind),
                  tintColor: colorForKind(binding.kind),
                }}
                keywords={bindingSearchHaystack(binding)}
                accessories={accessories}
                actions={bindingActions(binding)}
              />
            );
          })}
        </List.Section>
      )}

      {recents.length > 0 && (
        <List.Section title="Recents" subtitle={`${recents.length}`}>
          {recents.map((recent) => {
            const matchedBinding = bindingsByTarget.get(targetKey(recent.kind, recent.target));
            return (
              <List.Item
                key={`recent:${recent.kind}:${recent.target}`}
                id={`recent:${recent.kind}:${recent.target}`}
                title={matchedBinding?.nickname ?? formatTargetSummary(recent.kind, recent.target)}
                subtitle={
                  matchedBinding
                    ? (matchedBinding.note ?? formatTargetSummary(recent.kind, recent.target))
                    : kindLabel(recent.kind)
                }
                icon={Icon.Clock}
                keywords={
                  matchedBinding
                    ? bindingSearchHaystack(matchedBinding)
                    : [recent.target, recent.kind, kindLabel(recent.kind)]
                }
                accessories={[
                  {
                    tag: {
                      value: kindLabel(recent.kind),
                      color: colorForKind(recent.kind),
                    },
                  },
                  { date: new Date(recent.openedAt) },
                ]}
                actions={recentActions(recent, matchedBinding)}
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
