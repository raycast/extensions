import type { ReactNode } from "react";
import { Action, ActionPanel, Clipboard, getPreferenceValues, Icon, Keyboard, Toast } from "@raycast/api";
import { cmdShift } from "../components/actions";
import type { Family } from "../types/catalog";
import { css2Url, defaultSelection, fontFamilyDeclaration, importRule, linkTag, type Selection } from "../utils/css2";
import { tilde } from "../utils/format";
import { canInstall, downloadFamily, expandHome } from "../utils/install";
import type { InstallState } from "../utils/installState";
import { getLogger } from "../utils/logger";
import { failure, revealAction, startToast } from "../utils/toast";
import { specimenUrl } from "../utils/urls";
import { AboutView, LicenseView } from "../views/FontInfo";
import { activateFont, deactivateFont, installFont, moveFont, uninstallFont, updateFont } from "./lifecycle";

const log = getLogger("Download");

async function download(family: Family) {
  const { downloadDirectory } = getPreferenceValues<Preferences>();
  const toast = await startToast({ style: Toast.Style.Animated, title: `Downloading ${family.family}…` });
  try {
    const folder = await downloadFamily(family, expandHome(downloadDirectory || "~/Downloads"));
    log.info(`Downloaded ${family.family}`, { folder: tilde(folder) });
    await toast.finish({
      style: Toast.Style.Success,
      title: `Downloaded ${family.family}`,
      primaryAction: revealAction(folder),
      secondaryAction: {
        title: "Copy Path",
        shortcut: Keyboard.Shortcut.Common.CopyPath,
        onAction: () => Clipboard.copy(folder),
      },
    });
  } catch (error) {
    log.error(`Download failed: ${family.family}`, error);
    await toast.finish(failure(`Couldn't download ${family.family}`, error));
  }
}

export type Lifecycle = { state: InstallState | undefined; onChanged: () => void | Promise<void>; manage?: ReactNode };

type LifecycleParts = { first: ReactNode[]; secondary: ReactNode[]; finder: ReactNode; destructive: ReactNode };

/**
 * The install actions for one family, split by where they go in the panel. With `manage` (the search
 * grid), Return opens Manage Font for anything installed. Without it (inside Manage), Return is the
 * on/off switch itself. `family` is undefined for a family Google has retired: it can still be
 * switched and uninstalled, but not installed or updated.
 */
export function lifecycleActions(
  name: string,
  family: Family | undefined,
  { state, onChanged, manage }: Lifecycle,
): LifecycleParts {
  const none: LifecycleParts = { first: [], secondary: [], finder: null, destructive: null };
  if (!canInstall) return none;
  if (!state) {
    if (!family) return none;
    return {
      ...none,
      first: [
        <Action
          key="install"
          title="Install Font"
          icon={Icon.Download}
          onAction={() => installFont(family, onChanged)}
        />,
      ],
    };
  }

  const manageAction = manage ? (
    <Action.Push key="manage" title="Manage Font" icon={Icon.Gear} target={manage} />
  ) : null;

  if (state.kind === "library") {
    const { entry } = state;
    const activate = (
      <Action
        key="activate"
        title="Activate Font"
        icon={Icon.CircleProgress100}
        onAction={() => activateFont(name, onChanged)}
      />
    );
    const deactivate = (
      <Action
        key="deactivate"
        title="Deactivate Font"
        icon={Icon.Circle}
        shortcut={cmdShift("a")}
        onAction={() => deactivateFont(name, onChanged)}
      />
    );
    const update =
      state.outdated && family ? (
        <Action
          key="update"
          title="Update Font"
          icon={Icon.ArrowClockwise}
          shortcut={cmdShift("u")}
          onAction={() => updateFont(family, onChanged)}
        />
      ) : null;
    // Status unknown: offer both. macOS treats activating an active font, or the reverse, as already done.
    const unknown = state.active === undefined;
    return {
      first: manage
        ? state.active === false
          ? [activate, manageAction]
          : [manageAction]
        : [state.active ? deactivate : activate],
      secondary: [
        update,
        manage && state.active !== false ? (unknown ? [activate, deactivate] : deactivate) : null,
        !manage && unknown ? deactivate : null,
      ],
      finder: <Action.ShowInFinder key="finder" path={entry.folder} />,
      destructive: (
        <Action
          key="uninstall"
          title="Uninstall Font"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={() => uninstallFont(name, entry, onChanged)}
        />
      ),
    };
  }

  const move = state.movable ? (
    <Action
      key="move"
      title="Move into Library"
      icon={Icon.ArrowRightCircle}
      onAction={() => moveFont(name, state.files, onChanged)}
    />
  ) : null;
  const finder = <Action.ShowInFinder key="finder" path={state.files[0]} />;
  if (manage) return { first: [manageAction], secondary: [move], finder, destructive: null };
  return move
    ? { first: [move], secondary: [], finder, destructive: null }
    : { first: [finder], secondary: [], finder: null, destructive: null };
}

type Props = {
  family: Family;
  /** Defaults to the family's full variable range, or all of its static styles. */
  selection?: Selection;
  /** Actions that come first, e.g. the style picker's toggle. */
  leading?: ReactNode;
  /** Actions on the wider scope (the catalog or the view), rendered in their own section. */
  children?: ReactNode;
  childrenTitle?: string;
  /** The style picker to push, when this panel is not already inside it. */
  stylePicker?: ReactNode;
  /** Install, activate, update, move, and uninstall. Omitted inside the style picker. */
  lifecycle?: Lifecycle;
};

/**
 * One family's panel, in sections: the family itself (what Return does, and its lifecycle), Info,
 * Embed, Files, then whatever the view adds. Uninstall stays in the family's own section (it destroys
 * the family) but never first or second, so neither Return nor ⌘↵ can reach it. In Manage, Show in
 * Finder takes the ⌘↵ slot, so ⌘↵ never changes a font there.
 */
export function FontActions({ family, selection, leading, children, childrenTitle, stylePicker, lifecycle }: Props) {
  const url = css2Url([{ family, selection: selection ?? defaultSelection(family) }]);
  const life = lifecycle
    ? lifecycleActions(family.family, family, lifecycle)
    : { first: [], secondary: [], finder: null, destructive: null };
  const inManage = Boolean(lifecycle && !lifecycle.manage);
  return (
    <ActionPanel>
      <ActionPanel.Section title={family.family}>
        {leading}
        {life.first}
        {/* Second when it can be: Raycast binds the second action to ⌘↵ (ctrl+↵ on Windows). */}
        {stylePicker ? <Action.Push title="Choose Styles…" icon={Icon.Lowercase} target={stylePicker} /> : null}
        {inManage ? life.finder : null}
        {life.secondary}
        {life.destructive}
      </ActionPanel.Section>
      <ActionPanel.Section title="Info">
        <Action.Push
          title="Show About"
          icon={Icon.Info}
          target={<AboutView family={family} />}
          shortcut={{ macOS: { modifiers: ["cmd"], key: "i" }, Windows: { modifiers: ["ctrl"], key: "i" } }}
        />
        <Action.Push
          title="Show License"
          icon={Icon.Document}
          target={<LicenseView family={family} />}
          shortcut={cmdShift("l")}
        />
        <Action.OpenInBrowser
          title="Open Specimen"
          url={specimenUrl(family)}
          shortcut={Keyboard.Shortcut.Common.Open}
        />
      </ActionPanel.Section>
      <ActionPanel.Section title="Embed">
        <Action.CopyToClipboard title="Copy Link Tag" content={linkTag(url)} shortcut={Keyboard.Shortcut.Common.Copy} />
        <Action.CopyToClipboard title="Copy Import Rule" content={importRule(url)} shortcut={cmdShift("i")} />
        <Action.CopyToClipboard
          title="Copy Font-Family Declaration"
          content={fontFamilyDeclaration(family)}
          shortcut={cmdShift("f")}
        />
        <Action.CopyToClipboard
          title="Copy Family Name"
          content={family.family}
          shortcut={Keyboard.Shortcut.Common.CopyName}
        />
      </ActionPanel.Section>
      <ActionPanel.Section title="Files">
        <Action
          title="Download Font Files"
          icon={Icon.SaveDocument}
          shortcut={Keyboard.Shortcut.Common.Save}
          onAction={() => download(family)}
        />
        {inManage ? null : life.finder}
      </ActionPanel.Section>
      {children ? <ActionPanel.Section title={childrenTitle}>{children}</ActionPanel.Section> : null}
    </ActionPanel>
  );
}
