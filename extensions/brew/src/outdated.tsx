/**
 * Show Upgrades: review the outdated packages, choose which to include, and
 * run the upgrade.
 *
 * The list opens with everything not pinned selected — exactly what a plain
 * `brew upgrade` would do — so running immediately is equivalent to Upgrade
 * All. A pin is a lock, matching brew's own behavior: a pinned package cannot
 * be selected, and upgrading one means unpinning it first, which selects it.
 * Formulae and casks behave identically here.
 * Upgrades are reported via the toast/HUD, with the icon of each item
 * reflecting its selection and upgrade status.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Action, ActionPanel, Icon, Keyboard, launchCommand, LaunchType, showToast, Toast } from "@raycast/api";
import {
  brewPinnedIdentifiers,
  brewUpgradePackagesCommand,
  ensureError,
  markOutdatedSnapshotDirty,
  pinnedBeforeUpgrade,
  showBrewFailureToast,
  upgradeKey,
  type OutdatedCask,
  type OutdatedFormula,
  type OutdatedResults,
  type PinKind,
  type UpgradePackage,
  type UpgradePackageStatus,
} from "./utils";
import {
  applyPinChange,
  applyPinOverrides,
  confirmedPinOverrides,
  mergeSelectionState,
  resolveRunActionState,
  selectedPackages,
  selectionKey,
  setAllSelection,
  shownPackages,
  toggleSelection,
  type RunActionState,
  type SelectablePackage,
  type SelectionState,
} from "./utils/upgrade-selection";
import { useBrewOutdated } from "./hooks/useBrewOutdated";
import { useBrewUpgrade } from "./hooks/useBrewUpgrade";
import { InstallableFilterDropdown, InstallableFilterType } from "./components/filter";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { OutdatedActionSections, OutdatedUpgradeAction, UpgradingActionPanel } from "./components/actionPanels";
import { pin, unpin } from "./components/actions";
import { OutdatedList, statusIcon } from "./components/outdatedList";
import { UpgradePreview } from "./components/installPreview";
import { STATUS_COLOR } from "./components/palette";
import { useTerminalApp } from "./utils/terminal";
import { ensureTrusted } from "./components/trust";
import { packageKey } from "./components/busy";
import { anyInFlightLabel, claimInFlight } from "./utils/inFlight";

// Blue, not green: green CheckCircle is the engine's "upgraded" outcome icon,
// and a selection that shares it makes the post-run list (kept open unless
// the closeAfterAction preference is set) unreadable — "chosen for the next
// run" and "done in the last run" must not look identical.
// Included and excluded are two states of one control, so they share a tint and
// differ only in glyph — two different greys read as two unrelated things.
// Blue means "in progress" in the icon vocabulary (see palette.ts), so the
// neutral primary tint is what is left for a selection.
const SELECTION_TINT = STATUS_COLOR.attention;
const INCLUDED_ICON = { source: Icon.CheckCircle, tintColor: SELECTION_TINT };
const EXCLUDED_ICON = { source: Icon.CircleDisabled, tintColor: STATUS_COLOR.muted };
// A pinned row is excluded too — the pin accessory is what says why.
const PINNED_ICON = EXCLUDED_ICON;

function ShowUpgradesContent() {
  const [filter, setFilter] = useState(InstallableFilterType.all);
  const [searchText, setSearchText] = useState("");
  const { isLoading, isRefreshing, data, error, revalidate, cancelRefresh } = useBrewOutdated();
  const upgrade = useBrewUpgrade();
  const { terminalName, terminalIcon, runCommandInTerminal } = useTerminalApp();

  // The user's last full selection map; the review selection shown is this
  // merged with the freshest package list (new packages get the default,
  // vanished ones are dropped, pinned ones are forced out).
  const [selection, setSelection] = useState<SelectionState>(new Map());
  // Locally made pin changes that must win over a stale in-flight fetch
  // until brew's own data catches up.
  const [pinOverrides, setPinOverrides] = useState<ReadonlyMap<string, boolean>>(new Map());

  // During a run the review deliberately stays on the pre-run data: a
  // package the run's update discovered was not reviewed and must read "Not
  // in this upgrade" rather than selected. After the run the review follows
  // the re-fetch below and settles to post-run reality, falling back to the
  // run's own snapshot only until data exists.
  const reviewSource = upgrade.isUpgrading ? data : (data ?? upgrade.outdated);

  // After a run, re-fetch so the review reflects what is outdated now:
  // upgraded packages drop off (the toast reports the count), failures stay
  // visible with their status, and a completed review is never backed by the
  // snapshot taken before the upgrades. The run already did its own brew
  // update, so this fetch is cheap and current.
  const wasUpgradingRef = useRef(false);
  useEffect(() => {
    if (upgrade.isUpgrading) {
      wasUpgradingRef.current = true;
      return;
    }
    if (wasUpgradingRef.current) {
      wasUpgradingRef.current = false;
      revalidate();
    }
  }, [upgrade.isUpgrading, revalidate]);

  const reviewPackages = useMemo<SelectablePackage[]>(() => {
    const fetched: SelectablePackage[] = [
      ...(reviewSource?.formulae ?? []).map((f) => ({
        kind: "formula" as const,
        name: f.name,
        pinned: f.pinned,
      })),
      ...(reviewSource?.casks ?? []).map((c) => ({
        kind: "cask" as const,
        name: c.name,
        pinned: c.pinned,
      })),
    ];
    return applyPinOverrides(fetched, pinOverrides);
  }, [reviewSource, pinOverrides]);

  // Retire overrides once a fetch agrees with them (or their package left)
  useEffect(() => {
    if (!data) return;
    setPinOverrides((previous) => {
      if (previous.size === 0) return previous;
      // Both kinds, or confirmedPinOverrides reads every cask as "no longer
      // outdated" and retires its override on the next fetch — handing authority
      // back to a possibly stale `pinned` and undoing the race protection the
      // overrides exist to provide.
      const fetched = [
        ...data.formulae.map((f) => ({ kind: "formula" as const, name: f.name, pinned: f.pinned })),
        ...data.casks.map((c) => ({ kind: "cask" as const, name: c.name, pinned: c.pinned })),
      ];
      const retired = confirmedPinOverrides(fetched, previous);
      if (retired.length === 0) return previous;
      const next = new Map(previous);
      for (const key of retired) next.delete(key);
      return next;
    });
  }, [data]);

  const reviewSelection = useMemo(() => mergeSelectionState(selection, reviewPackages), [selection, reviewPackages]);

  const lockedKeys = useMemo(
    () => new Set(reviewPackages.filter((p) => p.pinned === true).map((p) => selectionKey(p.kind, p.name))),
    [reviewPackages],
  );
  const pendingUpgradableCount = useMemo(
    () =>
      reviewPackages.filter(
        (p) =>
          p.pinned !== true &&
          upgrade.states.get(upgradeKey({ name: p.name, isCask: p.kind === "cask" }))?.status !== "upgraded",
      ).length,
    [reviewPackages, upgrade.states],
  );
  // The run, Select All and Deselect All cover the rows the list shows: a
  // package the kind filter or the search hides stays as it is, so Upgrade All
  // never upgrades a package the user filtered away.
  const shown = useMemo(
    () =>
      shownPackages(
        reviewPackages,
        filter === InstallableFilterType.all ? undefined : filter === InstallableFilterType.casks ? "cask" : "formula",
        searchText,
      ),
    [reviewPackages, filter, searchText],
  );
  const runPackages = useMemo(() => selectedPackages(shown, reviewSelection), [shown, reviewSelection]);
  const pendingRunPackages = useMemo(
    () =>
      runPackages.filter(
        (p) => upgrade.states.get(upgradeKey({ name: p.name, isCask: p.kind === "cask" }))?.status !== "upgraded",
      ),
    [runPackages, upgrade.states],
  );
  const shownUpgradableCount = shown.filter((p) => p.pinned !== true).length;
  const allSelected = runPackages.length === shownUpgradableCount && shownUpgradableCount > 0;
  const runActionState = resolveRunActionState(pendingRunPackages.length, pendingUpgradableCount, runPackages.length);
  // The packages of the run under way, kept from its start: the filter may
  // change mid-run, and a row outside the run must not read "Pending".
  const [runKeys, setRunKeys] = useState<ReadonlySet<string>>(new Set());
  const startingRef = useRef(false);
  // Claims and active flag held after launching an upgrade in Terminal until
  // the user refreshes (or the view unmounts), so in-app upgrades do not race
  // Homebrew's lock against the running terminal process.
  const terminalClaimsRef = useRef<Array<() => void>>([]);
  const terminalRunRef = useRef(false);
  const [terminalRunActive, setTerminalRunActive] = useState(false);

  const releaseTerminalClaims = useCallback(() => {
    for (const release of terminalClaimsRef.current) {
      release();
    }
    terminalClaimsRef.current = [];
    terminalRunRef.current = false;
    setTerminalRunActive(false);
  }, []);

  useEffect(() => releaseTerminalClaims, [releaseTerminalClaims]);

  const handleAction = useCallback(() => {
    releaseTerminalClaims();
    // Show the refreshed results, rather than those fetched by the upgrade
    upgrade.reset();
    return revalidate();
  }, [releaseTerminalClaims, upgrade, revalidate]);

  const showTerminalBusyToast = useCallback(async () => {
    await showToast({
      style: Toast.Style.Failure,
      title: "Brew is Busy",
      message: `Refresh the list after ${terminalName} finishes`,
      primaryAction: {
        title: "Refresh",
        onAction: (toast) => {
          void toast.hide();
          void handleAction();
        },
      },
    });
  }, [terminalName, handleAction]);

  const startUpgrade = useCallback(async () => {
    if (upgrade.isUpgrading || startingRef.current) return;
    if (terminalRunRef.current) {
      await showTerminalBusyToast();
      return;
    }
    const busy = anyInFlightLabel();
    if (busy) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Brew is Busy",
        message: busy,
      });
      return;
    }
    // A package the last run already upgraded stays visible with its status,
    // but launching another run for it would only no-op after a pointless
    // brew update — the engine's own reconciliation would drop it anyway.
    const packages: UpgradePackage[] = pendingRunPackages.map((p) => ({ name: p.name, isCask: p.kind === "cask" }));
    if (packages.length === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: runPackages.length > 0 ? "Nothing Left to Upgrade" : "Nothing Selected",
        message:
          runPackages.length > 0
            ? "All selected packages have already been upgraded"
            : "Select at least one package to upgrade",
      });
      return;
    }
    // `isUpgrading` stays false while the refresh below is cancelled, so a
    // second start in that window (say, after switching the filter) would
    // replace this run's keys though the hook rejects its run. Held until the
    // run ends, this makes the first start the only one.
    startingRef.current = true;
    try {
      // The run issues its own `brew update`, and Homebrew refuses concurrent
      // updates — abort the hook's background refresh and wait for its process
      // to release the update lock before the run starts.
      await cancelRefresh();
      if (upgrade.states.size > 0) upgrade.reset();
      setRunKeys(new Set(packages.map((pkg) => selectionKey(pkg.isCask ? "cask" : "formula", pkg.name))));
      await upgrade.upgradeAll(packages);
    } finally {
      startingRef.current = false;
    }
  }, [upgrade, cancelRefresh, pendingRunPackages, runPackages.length, showTerminalBusyToast]);

  const startUpgradeInTerminal = useCallback(async () => {
    if (upgrade.isUpgrading || startingRef.current) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Brew is Busy",
        message: "An upgrade is already running",
      });
      return;
    }
    if (terminalRunRef.current) {
      await showTerminalBusyToast();
      return;
    }
    const busy = anyInFlightLabel();
    if (busy) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Brew is Busy",
        message: busy,
      });
      return;
    }
    const selectedKeys = new Set(pendingRunPackages.map((p) => selectionKey(p.kind, p.name)));
    const base = applyPinOverridesToResults(data ?? upgrade.outdated, pinOverrides);
    const candidateTargets: Array<OutdatedCask | OutdatedFormula> = [
      ...(base?.formulae.filter((f) => f.pinned !== true && selectedKeys.has(selectionKey("formula", f.name))) ?? []),
      ...(base?.casks.filter((c) => c.pinned !== true && selectedKeys.has(selectionKey("cask", c.name))) ?? []),
    ];
    if (candidateTargets.length === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: runPackages.length > 0 ? "Nothing Left to Upgrade" : "Nothing Selected",
        message:
          runPackages.length > 0
            ? "All selected packages have already been upgraded"
            : "Select at least one package to upgrade",
      });
      return;
    }
    startingRef.current = true;
    try {
      let pins: { formulae: Set<string>; casks: Set<string> };
      try {
        pins = await brewPinnedIdentifiers();
      } catch (err) {
        await showBrewFailureToast("Upgrade in terminal failed", ensureError(err));
        return;
      }
      const targets = candidateTargets.filter((pkg) => !pinnedBeforeUpgrade(pins, pkg, { allowUnpin: false }));
      if (targets.length === 0) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Nothing to Upgrade",
          message: "All selected packages are pinned",
        });
        revalidate();
        return;
      }
      for (const pkg of targets) {
        if (!(await ensureTrusted(pkg))) return;
      }
      await cancelRefresh();
      const busyAfterAwait = anyInFlightLabel();
      if (busyAfterAwait) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Brew is Busy",
          message: busyAfterAwait,
        });
        return;
      }
      try {
        await runCommandInTerminal(brewUpgradePackagesCommand(targets));
      } catch (err) {
        await showBrewFailureToast("Could not open terminal", ensureError(err));
        return;
      }
      markOutdatedSnapshotDirty();
      const label = `Upgrading in ${terminalName}…`;
      terminalClaimsRef.current = targets
        .map((pkg) => claimInFlight(packageKey(pkg), label))
        .filter((release): release is () => void => release !== undefined);
      terminalRunRef.current = true;
      setTerminalRunActive(true);
      await showToast({
        style: Toast.Style.Success,
        title: `Upgrading in ${terminalName}`,
        message: "Refresh when finished to update the list",
        primaryAction: {
          title: "Refresh",
          onAction: (toast) => {
            void toast.hide();
            void handleAction();
          },
        },
      });
    } finally {
      startingRef.current = false;
    }
  }, [
    pendingRunPackages,
    runPackages.length,
    upgrade.isUpgrading,
    upgrade.outdated,
    data,
    pinOverrides,
    cancelRefresh,
    runCommandInTerminal,
    terminalName,
    handleAction,
    showTerminalBusyToast,
    revalidate,
  ]);

  const toggle = useCallback((key: string) => setSelection(toggleSelection(reviewSelection, key)), [reviewSelection]);

  const toggleAll = useCallback(
    () =>
      setSelection(
        setAllSelection(
          reviewSelection,
          !allSelected,
          lockedKeys,
          new Set(shown.map((p) => selectionKey(p.kind, p.name))),
        ),
      ),
    [reviewSelection, allSelected, lockedKeys, shown],
  );

  const handlePinChange = useCallback(
    async (item: OutdatedCask | OutdatedFormula, kind: PinKind, pinned: boolean) => {
      const ok = pinned ? await pin(item, kind) : await unpin(item, kind);
      if (!ok) return;
      const key = selectionKey(kind, item.name);
      setPinOverrides((previous) => new Map(previous).set(key, pinned));
      setSelection(applyPinChange(reviewSelection, key, pinned));
      revalidate();
    },
    [reviewSelection, revalidate],
  );

  const icon = useCallback(
    (item: OutdatedCask | OutdatedFormula, isCask: boolean) => {
      const state = upgrade.states.get(upgradeKey({ name: item.name, isCask }));
      if (state) return statusIcon(state);
      const key = selectionKey(isCask ? "cask" : "formula", item.name);
      const pinned = pinOverrides.get(key) ?? item.pinned;
      if (pinned) return { value: PINNED_ICON, tooltip: "Pinned — unpin to include" };
      if (upgrade.isUpgrading ? !runKeys.has(key) : reviewSelection.get(key) !== true) {
        return {
          value: EXCLUDED_ICON,
          tooltip: upgrade.isUpgrading ? "Not in this upgrade" : "Excluded from upgrade",
        };
      }
      return upgrade.isUpgrading ? statusIcon(undefined) : { value: INCLUDED_ICON, tooltip: "Included in upgrade" };
    },
    [upgrade.states, upgrade.isUpgrading, pinOverrides, reviewSelection, runKeys],
  );

  // The list partitions rows into Pinned sections and draws the tack from each
  // item's own `pinned`, so it needs the same effective state the icons and
  // actions use — otherwise a just-pinned package sits in the wrong section,
  // with the wrong accessory, until a refetch lands (or forever, if it fails).
  // It is also what tells the whole-machine preview which of its rows are
  // casks: brew's upgrade table does not say.
  const listSource = applyPinOverridesToResults(
    upgrade.isUpgrading ? (upgrade.outdated ?? data) : (data ?? upgrade.outdated),
    pinOverrides,
  );

  const actions = useCallback(
    (item: OutdatedCask | OutdatedFormula, isCask: boolean) => {
      if (upgrade.isUpgrading) {
        return (
          <UpgradingActionPanel
            outdated={item}
            pinned={(pinOverrides.get(selectionKey(isCask ? "cask" : "formula", item.name)) ?? item.pinned) === true}
            onCancel={upgrade.cancel}
          />
        );
      }
      const key = selectionKey(isCask ? "cask" : "formula", item.name);
      return (
        <ReviewActionPanel
          outdated={item}
          results={listSource}
          isCask={isCask}
          pinned={(pinOverrides.get(key) ?? item.pinned) === true}
          included={reviewSelection.get(key) === true}
          runActionState={runActionState}
          terminalName={terminalName}
          terminalIcon={terminalIcon}
          terminalRunActive={terminalRunActive}
          allSelected={allSelected}
          onToggle={() => toggle(key)}
          onToggleAll={toggleAll}
          onStart={startUpgrade}
          onRunInTerminal={startUpgradeInTerminal}
          onTerminalBusy={showTerminalBusyToast}
          onPinChange={(pinned) => handlePinChange(item, isCask ? "cask" : "formula", pinned)}
          onUpgrade={(status) => upgrade.setPackageState({ name: item.name, isCask }, { status })}
          onAction={handleAction}
        />
      );
    },
    [
      upgrade,
      listSource,
      pinOverrides,
      reviewSelection,
      runActionState,
      terminalName,
      terminalIcon,
      terminalRunActive,
      allSelected,
      toggle,
      toggleAll,
      startUpgrade,
      startUpgradeInTerminal,
      showTerminalBusyToast,
      handlePinChange,
      handleAction,
    ],
  );

  return (
    <OutdatedList
      outdated={listSource}
      isLoading={isLoading || isRefreshing || upgrade.isUpgrading}
      filterType={filter}
      searchBarPlaceholder={upgrade.isUpgrading ? "Upgrading…" : undefined}
      searchBarAccessory={<InstallableFilterDropdown onSelect={setFilter} />}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      icon={icon}
      actions={actions}
      onAction={handleAction}
      error={error}
      onRetry={handleAction}
      emptyActions={
        <ActionPanel>
          <Action title="Show Installed Packages" icon={Icon.List} onAction={showInstalled} />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={handleAction}
          />
        </ActionPanel>
      }
    />
  );
}

async function showInstalled() {
  try {
    await launchCommand({ name: "installed", type: LaunchType.UserInitiated });
  } catch (err) {
    await showBrewFailureToast("Could Not Open Show Installed", ensureError(err));
  }
}

/**
 * A copy of the outdated results with locally made pin changes applied, so the
 * list renders the same pin state the icons and action guards already use.
 *
 * Returns the input untouched when there is nothing to override, keeping the
 * object identity React memoization depends on, and never mutates it: the same
 * payload is held by the fetch cache and the upgrade engine's snapshot.
 */
function applyPinOverridesToResults(
  results: OutdatedResults | undefined,
  overrides: ReadonlyMap<string, boolean>,
): OutdatedResults | undefined {
  if (!results || overrides.size === 0) {
    return results;
  }
  const withOverride = <T extends { name: string; pinned: boolean }>(kind: PinKind, items: T[]): T[] =>
    items.map((item) => {
      const pinned = overrides.get(selectionKey(kind, item.name));
      return pinned === undefined || pinned === item.pinned ? item : { ...item, pinned };
    });

  return {
    ...results,
    formulae: withOverride("formula", results.formulae),
    casks: withOverride("cask", results.casks),
  };
}

function ReviewActionPanel(props: {
  outdated: OutdatedCask | OutdatedFormula;
  /**
   * Every outdated package, not just this row's — the whole-machine preview
   * resolves each of its rows to a formula or a cask by name from these lists,
   * because brew's upgrade table does not mark which is which.
   */
  results: OutdatedResults | undefined;
  isCask: boolean;
  pinned: boolean;
  included: boolean;
  /**
   * Present when at least one package is selected. Absent, the panel still
   * occupies the run slot with a prompt rather than dropping it — otherwise
   * Select All becomes the second action, and Raycast binds ⌘↩ to it.
   */
  runActionState: RunActionState;
  terminalName: string;
  terminalIcon: React.ComponentProps<typeof Action>["icon"];
  terminalRunActive: boolean;
  allSelected: boolean;
  onToggle: () => void;
  onToggleAll: () => void;
  onStart: () => void;
  onRunInTerminal: () => void;
  onTerminalBusy: () => void;
  onPinChange: (pinned: boolean) => void;
  onUpgrade: (status: UpgradePackageStatus) => void;
  onAction: (result: boolean) => void;
}) {
  // The second action in the panel is where Raycast binds ⌘↩ — the run
  // action sits there on every row so the review is runnable from anywhere.
  // With nothing selected there is nothing to run, but the slot still has to
  // be occupied: dropping it would make Select All the second action, and
  // ⌘↩ after a deliberate deselect would silently reselect everything.
  const runAction =
    props.runActionState.kind === "run" ? (
      <Action title={props.runActionState.title} icon={Icon.ArrowUpCircle} onAction={props.onStart} />
    ) : (
      <Action title={props.runActionState.title} icon={Icon.CheckCircle} onAction={props.onStart} />
    );
  const runInTerminalAction =
    props.runActionState.kind === "run" ? (
      <Action
        title={`Run ${props.runActionState.title} in ${props.terminalName}`}
        icon={props.terminalIcon}
        shortcut={{ modifiers: ["cmd", "opt"], key: "t" }}
        onAction={props.onRunInTerminal}
      />
    ) : null;
  // On demand only. `brew upgrade --dry-run` resolves a bottle manifest over
  // the network for every outdated package — tens of seconds on a full list —
  // so it must never run for the review list itself. Pushing the view is the
  // request; the pushed view puts its loading row up before the call starts.
  const previewAction = (
    <Action.Push
      title="Preview Upgrades"
      icon={Icon.Eye}
      shortcut={{ modifiers: ["cmd", "shift"], key: "i" }}
      target={<UpgradePreview outdated={props.results} onAction={props.onAction} />}
    />
  );
  // This row's own upgrade, not the machine's. Cheap next to the all-packages
  // preview above — one package resolves one bottle manifest — but the pushed
  // view still puts its loading row up before the call starts.
  // ⌘⌥I, because ⌘⇧I is taken here by Preview Upgrades; the same binding is
  // used in the installed-package panels so one key always means "preview this
  // package's upgrade".
  const previewOneAction = (
    <Action.Push
      title={`Preview Upgrade of ${props.outdated.name}`}
      icon={Icon.Eye}
      shortcut={{ modifiers: ["cmd", "opt"], key: "i" }}
      target={<UpgradePreview target={props.outdated} onAction={props.onAction} />}
    />
  );
  const toggleAllAction = (
    <Action
      title={props.allSelected ? "Deselect All" : "Select All"}
      icon={props.allSelected ? Icon.CircleDisabled : Icon.CheckCircle}
      shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
      onAction={props.onToggleAll}
    />
  );

  // A pin is a lock: upgrading a pinned formula means unpinning it, which
  // selects it — one gesture. It holds the first slot here because a pinned
  // row has no single-package upgrade to put there, and the run action must
  // stay in the second (see above).
  if (props.pinned) {
    return (
      <ActionPanel>
        <ActionPanel.Section>
          <Action
            title={props.isCask ? "Unpin Cask" : "Unpin Formula"}
            icon={Icon.TackDisabled}
            shortcut={Keyboard.Shortcut.Common.Pin}
            onAction={() => props.onPinChange(false)}
          />
          {runAction}
          {runInTerminalAction}
          {previewAction}
        </ActionPanel.Section>
        {/* Pinned: no upgrade command either — brew refuses an explicitly
            named pinned package outright. */}
        <OutdatedActionSections
          outdated={props.outdated}
          isCask={props.isCask}
          pinned
          onAction={props.onAction}
          omitPin
          omitUpgradeCommand
        >
          {/* No per-row toggle: a pinned row cannot be selected. */}
          {toggleAllAction}
        </OutdatedActionSections>
      </ActionPanel>
    );
  }

  const toggleAction = (
    <Action
      title={props.included ? "Deselect" : "Select"}
      icon={props.included ? Icon.CircleDisabled : Icon.CheckCircle}
      shortcut={{ modifiers: ["cmd", "shift"], key: "x" }}
      onAction={props.onToggle}
    />
  );
  // Select leads a deselected row, the way Unpin leads a pinned
  // one: ↩ on a package the user deliberately left out should put it back in,
  // not upgrade it behind their back.
  const toggleLeads = !props.included;

  return (
    <ActionPanel>
      <ActionPanel.Section>
        {props.included ? (
          props.terminalRunActive ? (
            <Action
              title={`Upgrading in ${props.terminalName}…`}
              icon={props.terminalIcon}
              onAction={props.onTerminalBusy}
            />
          ) : (
            <OutdatedUpgradeAction
              outdated={props.outdated}
              isCask={props.isCask}
              pinned={props.pinned}
              onUpgrade={props.onUpgrade}
              onAction={props.onAction}
            />
          )
        ) : (
          toggleAction
        )}
        {runAction}
        {runInTerminalAction}
        {previewOneAction}
        {previewAction}
      </ActionPanel.Section>
      <OutdatedActionSections
        outdated={props.outdated}
        isCask={props.isCask}
        pinned={props.pinned}
        onAction={props.onAction}
        omitPin
      >
        {toggleLeads ? null : toggleAction}
        {toggleAllAction}
        {/* Selection-aware pin: pinning locks the package out of the run. */}
        <Action
          title={props.isCask ? "Pin Cask" : "Pin Formula"}
          icon={Icon.Tack}
          shortcut={Keyboard.Shortcut.Common.Pin}
          onAction={() => props.onPinChange(true)}
        />
      </OutdatedActionSections>
    </ActionPanel>
  );
}

export default function Main() {
  return (
    <ErrorBoundary>
      <ShowUpgradesContent />
    </ErrorBoundary>
  );
}
