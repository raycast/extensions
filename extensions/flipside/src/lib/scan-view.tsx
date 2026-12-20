import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  List,
  Toast,
  open,
  popToRoot,
  showHUD,
  showToast,
  useNavigation,
} from "@raycast/api";
import { FormValidation, showFailureToast, useForm, useLocalStorage } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import { homedir } from "os";
import { basename, join, resolve } from "path";
import { type AdfState, type Scanner, discoverScanner, getAdfState, scanPass } from "./escl";
import { collateDuplex, singleSidedPdf } from "./pdf";
import {
  debug,
  defaultSaveDir,
  delay,
  getPrefs,
  scanOptions,
  timestampName,
  writeFileWithOverwritePrompt,
} from "./util";

type Sides = "duplex" | "simplex";

type Phase =
  | "preparing"
  | "awaiting-load"
  | "scanning-fronts"
  | "awaiting-flip"
  | "scanning-backs"
  | "assembling"
  | "ready"
  | "error";

interface ScanResult {
  bytes: Uint8Array;
  pageCount: number;
}

interface ChooseFolderValues {
  directory: string[];
  pin: boolean;
}

interface RenameFileValues {
  filename: string;
}

const POLL_INTERVAL_MS = 1000;
const FAVORITES_STORAGE_KEY = "favorite-folders";
const RECENT_STORAGE_KEY = "recent-folders";
const MAX_RECENT_VISIBLE = 3;
const MAX_RECENT_STORED = 8;

function normalizeDir(dir: string): string {
  return resolve(dir);
}

function tildePath(dir: string): string {
  const home = homedir();
  if (dir === home) return "~";
  if (dir.startsWith(`${home}/`)) return `~/${dir.slice(home.length + 1)}`;
  return dir;
}

function folderLabel(dir: string): string {
  if (dir === homedir()) return "Home";
  return basename(dir) || dir;
}

function validateFilename(input: string): string | undefined {
  const trimmed = input.trim();
  if (!trimmed) return undefined;
  if (trimmed.includes("/") || trimmed.includes("\0")) return "File name cannot contain '/'.";
  if (trimmed === "." || trimmed === "..") return "Enter a valid file name.";
  return undefined;
}

function resolveFilename(input: string, fallbackName: string): string {
  let name = input.trim() || fallbackName;
  if (!name.toLowerCase().endsWith(".pdf")) name += ".pdf";
  return name;
}

function buildDefaultFavorites(defaultDir: string): string[] {
  const home = homedir();
  const candidates = [defaultDir, join(home, "Downloads"), join(home, "Documents"), join(home, "Desktop")];
  const unique: string[] = [];
  for (const dir of candidates) {
    const norm = normalizeDir(dir);
    if (!unique.includes(norm)) unique.push(norm);
  }
  return unique;
}

export function ScanView({ sides }: { sides: Sides }) {
  const prefs = getPrefs();
  const defaultDir = useMemo(() => normalizeDir(defaultSaveDir(prefs)), [prefs.saveDirectory]);
  const defaultFavorites = useMemo(() => buildDefaultFavorites(defaultDir), [defaultDir]);
  const initialFilename = useMemo(() => timestampName(), []);

  const {
    value: storedFavorites,
    setValue: setStoredFavorites,
    isLoading: favoritesLoading,
  } = useLocalStorage<string[]>(FAVORITES_STORAGE_KEY, defaultFavorites);

  const {
    value: storedRecent,
    setValue: setStoredRecent,
    isLoading: recentLoading,
  } = useLocalStorage<string[]>(RECENT_STORAGE_KEY, []);

  const favorites = useMemo(() => {
    const list = storedFavorites ?? defaultFavorites;
    return Array.from(new Set(list.map(normalizeDir)));
  }, [storedFavorites, defaultFavorites]);

  const recentFolders = useMemo(() => {
    const list = storedRecent ?? [];
    return Array.from(new Set(list.map(normalizeDir)))
      .filter((dir) => !favorites.includes(dir))
      .slice(0, MAX_RECENT_VISIBLE);
  }, [storedRecent, favorites]);

  const [runId, setRunId] = useState(0);
  const [phase, setPhase] = useState<Phase>("preparing");
  const [error, setError] = useState<string>();
  const [frontCount, setFrontCount] = useState(0);
  const [backCount, setBackCount] = useState(0);
  const [pageCount, setPageCount] = useState(0);
  const [filenameInput, setFilenameInput] = useState("");
  const [searchText, setSearchText] = useState("");
  const [selectedDir, setSelectedDir] = useState<string | null>(null);
  const [customDir, setCustomDir] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [activeItemId, setActiveItemId] = useState<string | undefined>(defaultFavorites[0]);

  const abortRef = useRef<AbortController | null>(null);
  const proceedCtrlRef = useRef<AbortController | null>(null);
  const toastRef = useRef<Toast | null>(null);
  const resultRef = useRef<ScanResult | null>(null);
  const selectedDirRef = useRef<string | null>(null);
  const filenameRef = useRef(filenameInput);
  const recentRef = useRef<string[]>([]);
  const savingRef = useRef(false);
  const openModalsRef = useRef<Set<symbol>>(new Set());
  const userNavigatedRef = useRef(false);

  filenameRef.current = filenameInput;
  recentRef.current = storedRecent ?? [];

  function setModalToken(token: symbol, isOpen: boolean) {
    if (isOpen) openModalsRef.current.add(token);
    else openModalsRef.current.delete(token);
  }

  useEffect(() => {
    if (!favoritesLoading && !recentLoading && !userNavigatedRef.current) {
      setActiveItemId(favorites[0] ?? recentFolders[0] ?? "__choose__");
    }
  }, [favoritesLoading, recentLoading, favorites, recentFolders]);

  const resolvedFilename = resolveFilename(filenameInput, initialFilename);

  async function savePdf(scanResult: ScanResult, folder: string, rawFilename: string) {
    if (savingRef.current) return;
    const validationErr = validateFilename(rawFilename);
    if (validationErr) {
      await showFailureToast(new Error(validationErr), { title: "Invalid file name" });
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const name = resolveFilename(rawFilename, initialFilename);
      const path = join(folder, name);
      const saved = await writeFileWithOverwritePrompt(path, scanResult.bytes);
      if (!saved) return;

      const normFolder = normalizeDir(folder);
      const nextRecent = [normFolder, ...recentRef.current.map(normalizeDir).filter((d) => d !== normFolder)].slice(
        0,
        MAX_RECENT_STORED,
      );
      await setStoredRecent(nextRecent);

      if (prefs.openAfterSave) {
        try {
          await open(path);
        } catch (openErr) {
          await showFailureToast(openErr, { title: `Saved ${name}, but could not open it` });
          await popToRoot();
          return;
        }
      }
      await showHUD(`Saved ${name} (${scanResult.pageCount} page${scanResult.pageCount === 1 ? "" : "s"})`);
      await popToRoot();
    } catch (e) {
      await showFailureToast(e, { title: "Could not save PDF" });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function selectOrSaveFolder(dir: string, allowToggle = false) {
    const norm = normalizeDir(dir);
    if (resultRef.current) {
      await savePdf(resultRef.current, norm, filenameRef.current);
      return;
    }
    if (allowToggle && selectedDirRef.current === norm) {
      clearSelection();
      return;
    }
    selectedDirRef.current = norm;
    setSelectedDir(norm);
    if (toastRef.current) {
      toastRef.current.message = `Selected: ${folderLabel(norm)}`;
    }
  }

  function clearSelection() {
    selectedDirRef.current = null;
    setSelectedDir(null);
    if (toastRef.current) {
      toastRef.current.message = undefined;
    }
  }

  async function toggleFavorite(dir: string) {
    const norm = normalizeDir(dir);
    const idx = favorites.indexOf(norm);
    if (idx !== -1) {
      const next = favorites.filter((d) => d !== norm);
      const keepAsCustom = selectedDirRef.current === norm;
      if (keepAsCustom) setCustomDir(norm);
      await setStoredFavorites(next);

      // Keep keyboard focus on the nearest surviving row.
      if (activeItemId === norm) {
        const fallback =
          next[Math.min(idx, next.length - 1)] ?? recentFolders[0] ?? (keepAsCustom ? norm : customDir) ?? "__choose__";
        userNavigatedRef.current = true;
        setActiveItemId(fallback);
      }

      if (toastRef.current) {
        toastRef.current.message = `Removed ${folderLabel(norm)} from Favorites`;
      } else {
        await showToast({ style: Toast.Style.Success, title: `Removed ${folderLabel(norm)} from Favorites` });
      }
    } else {
      const next = [norm, ...favorites.filter((d) => d !== norm)];
      await setStoredFavorites(next);
      if (customDir === norm) setCustomDir(null);
      if (toastRef.current) {
        toastRef.current.message = `Pinned ${folderLabel(norm)} to Favorites`;
      } else {
        await showToast({ style: Toast.Style.Success, title: `Pinned ${folderLabel(norm)} to Favorites` });
      }
    }
  }

  async function removeRecent(dir: string) {
    const norm = normalizeDir(dir);
    const idx = recentFolders.indexOf(norm);
    const nextStored = (storedRecent ?? []).map(normalizeDir).filter((d) => d !== norm);
    const nextVisible = recentFolders.filter((d) => d !== norm);
    if (selectedDirRef.current === norm) setCustomDir(norm);
    await setStoredRecent(nextStored);
    if (activeItemId === norm) {
      const fallback =
        nextVisible[Math.min(idx, nextVisible.length - 1)] ?? favorites[favorites.length - 1] ?? "__choose__";
      userNavigatedRef.current = true;
      setActiveItemId(fallback);
    }
  }

  async function handlePickedFolder(dir: string, pin: boolean) {
    const norm = normalizeDir(dir);
    // Update the selected folder synchronously before any async storage writes
    // so auto-save cannot race against a previously selected folder.
    selectedDirRef.current = norm;
    setSelectedDir(norm);
    userNavigatedRef.current = true;
    setActiveItemId(norm);
    if (toastRef.current) {
      toastRef.current.message = `Selected: ${folderLabel(norm)}`;
    }
    if (pin) {
      if (!favorites.includes(norm)) {
        await setStoredFavorites([norm, ...favorites]);
      }
      if (customDir === norm) setCustomDir(null);
    } else if (!favorites.includes(norm)) {
      setCustomDir(norm);
    }
    if (resultRef.current) {
      await savePdf(resultRef.current, norm, filenameRef.current);
    }
  }

  async function handleRenamedFile(nextName: string) {
    filenameRef.current = nextName;
    setFilenameInput(nextName);
    if (resultRef.current && selectedDirRef.current) {
      await savePdf(resultRef.current, selectedDirRef.current, nextName);
    }
  }

  function retryScan() {
    resultRef.current = null;
    setError(undefined);
    setFrontCount(0);
    setBackCount(0);
    setPageCount(0);
    setPhase("preparing");
    setRunId((n) => n + 1);
  }

  useEffect(() => {
    // Create a fresh controller per effect run. React StrictMode mounts the
    // effect twice in dev (run → cleanup/abort → run); a single shared
    // controller would leave the second run with an already-aborted signal.
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    run(ctrl.signal).catch((e: unknown) => {
      if (ctrl.signal.aborted) return;
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      setPhase("error");
      void showFailureToast(e, { title: "Scan failed" });
    });
    return () => ctrl.abort();
  }, [runId]);

  // Poll the ADF until it reaches `target`, or the user triggers Start Scan Now.
  async function waitForAdf(scanner: Scanner, target: AdfState, signal: AbortSignal) {
    const stepCtrl = new AbortController();
    proceedCtrlRef.current = stepCtrl;
    const pollCtrl = new AbortController();
    const abortPoll = () => pollCtrl.abort();
    signal.addEventListener("abort", abortPoll, { once: true });
    stepCtrl.signal.addEventListener("abort", abortPoll, { once: true });

    let unreachable = 0;
    try {
      for (;;) {
        if (signal.aborted) throw new Error("Cancelled.");
        if (stepCtrl.signal.aborted) return;
        const state = await getAdfState(scanner, pollCtrl.signal);
        if (signal.aborted) throw new Error("Cancelled.");
        if (stepCtrl.signal.aborted) return;
        if (state === target) return;
        if (state === "unknown") {
          if (++unreachable >= 8) {
            throw new Error(
              `Can't reach the scanner at ${scanner.base}. Check the Scanner Host preference and your network.`,
            );
          }
        } else {
          unreachable = 0;
        }
        try {
          await delay(POLL_INTERVAL_MS, pollCtrl.signal);
        } catch (e) {
          if (stepCtrl.signal.aborted && !signal.aborted) return;
          throw e;
        }
      }
    } finally {
      proceedCtrlRef.current = null;
      signal.removeEventListener("abort", abortPoll);
      stepCtrl.signal.removeEventListener("abort", abortPoll);
    }
  }

  async function finishScan(bytes: Uint8Array, totalPages: number, toast: Toast, signal: AbortSignal) {
    if (signal.aborted) return;
    if (toastRef.current === toast) await toast.hide();
    const scanResult: ScanResult = { bytes, pageCount: totalPages };
    resultRef.current = scanResult;
    setPageCount(totalPages);
    setPhase("ready");
    if (selectedDirRef.current && openModalsRef.current.size === 0) {
      await savePdf(scanResult, selectedDirRef.current, filenameRef.current);
    } else {
      await showToast({
        style: Toast.Style.Success,
        title: `PDF ready (${totalPages} page${totalPages === 1 ? "" : "s"})`,
        message: "Press ↩ on a folder to save",
      });
    }
  }

  async function run(signal: AbortSignal) {
    if (signal.aborted) return;
    const opts = scanOptions(prefs);
    const dpi = opts.resolution;
    debug(`run: sides=${sides}, opts=`, opts, "prefs.scannerHost=", JSON.stringify(prefs.scannerHost));

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Finding scanner…",
      message: selectedDirRef.current ? `Selected: ${folderLabel(selectedDirRef.current)}` : undefined,
    });
    if (signal.aborted) {
      if (!toastRef.current) await toast.hide();
      return;
    }
    toastRef.current = toast;
    try {
      const scanner = await discoverScanner(prefs.scannerHost, signal);
      if (signal.aborted) throw new Error("Cancelled.");

      // Pass 1 — fronts
      const initialState = await getAdfState(scanner, signal);
      if (signal.aborted) throw new Error("Cancelled.");
      debug(`run: initial ADF state = ${initialState}`);
      if (initialState !== "loaded") {
        setPhase("awaiting-load");
        toast.title = "Waiting for paper…";
        await waitForAdf(scanner, "loaded", signal);
      }
      if (signal.aborted) throw new Error("Cancelled.");
      setPhase("scanning-fronts");
      const frontNoun = sides === "duplex" ? "front" : "page";
      toast.title = sides === "duplex" ? "Scanning fronts…" : "Scanning pages…";
      const fronts = await scanPass(scanner, opts, signal, (n) => {
        setFrontCount(n);
        toast.title = `Scanned ${n} ${frontNoun}${n === 1 ? "" : "s"}…`;
      });
      if (fronts.length === 0) throw new Error("No pages were scanned. Is the ADF loaded?");

      if (sides === "simplex") {
        setPhase("assembling");
        toast.title = "Building PDF…";
        const bytes = await singleSidedPdf(fronts, dpi);
        await finishScan(bytes, fronts.length, toast, signal);
        return;
      }

      // Pass 2 — backs
      setPhase("awaiting-flip");
      toast.title = "Flip the stack and reload";
      await waitForAdf(scanner, "loaded", signal);
      if (signal.aborted) throw new Error("Cancelled.");
      setPhase("scanning-backs");
      toast.title = "Scanning backs…";
      const backs = await scanPass(scanner, opts, signal, (n) => {
        setBackCount(n);
        toast.title = `Scanned ${n} back${n === 1 ? "" : "s"}…`;
      });
      if (backs.length === 0) throw new Error("No back pages were scanned.");

      setPhase("assembling");
      toast.title = "Building PDF…";
      const bytes = await collateDuplex(fronts, backs, dpi);
      await finishScan(bytes, fronts.length + backs.length, toast, signal);
    } catch (e) {
      if (toastRef.current === toast) await toast.hide();
      throw e;
    } finally {
      if (toastRef.current === toast) toastRef.current = null;
    }
  }

  const busy =
    saving ||
    favoritesLoading ||
    recentLoading ||
    phase === "preparing" ||
    phase === "scanning-fronts" ||
    phase === "scanning-backs" ||
    phase === "assembling";
  const waiting = phase === "awaiting-load" || phase === "awaiting-flip";
  const startNowTitle = phase === "awaiting-flip" ? "Start Back Scan Now" : "Start Scan Now";
  const showCustomRow = customDir !== null && !favorites.includes(customDir) && !recentFolders.includes(customDir);
  const firstFolderId = favorites[0] ?? recentFolders[0] ?? (showCustomRow && customDir ? customDir : "__choose__");
  const visibleIds = [
    "__status__",
    "__rename__",
    ...favorites,
    ...recentFolders,
    ...(showCustomRow && customDir ? [customDir] : []),
    "__choose__",
  ];
  const effectiveSelectedId = activeItemId && visibleIds.includes(activeItemId) ? activeItemId : firstFolderId;

  function makeChooseFolderTarget() {
    return (
      <ChooseFolderForm
        defaultDir={selectedDir ?? defaultDir}
        isReady={phase === "ready"}
        onModalChange={setModalToken}
        onPick={handlePickedFolder}
      />
    );
  }

  function makeRenameTarget() {
    return (
      <RenameFileForm
        currentName={filenameInput}
        placeholder={initialFilename}
        willSaveImmediately={phase === "ready" && selectedDir !== null}
        onModalChange={setModalToken}
        onRename={handleRenamedFile}
      />
    );
  }

  function commonSecondaryActions(opts?: {
    includeStartNow?: boolean;
    includeRename?: boolean;
    includeChoose?: boolean;
    includeClear?: boolean;
    includeRetry?: boolean;
  }) {
    const {
      includeStartNow = true,
      includeRename = true,
      includeChoose = true,
      includeClear = true,
      includeRetry = true,
    } = opts ?? {};
    return (
      <>
        {includeRename && (
          <Action.Push
            title="Rename PDF"
            icon={Icon.Pencil}
            shortcut={{ modifiers: ["cmd"], key: "e" }}
            target={makeRenameTarget()}
          />
        )}
        {waiting && includeStartNow && (
          <Action
            title={startNowTitle}
            icon={Icon.ArrowRight}
            shortcut={{ modifiers: ["cmd", "shift"], key: "return" }}
            onAction={() => {
              proceedCtrlRef.current?.abort();
            }}
          />
        )}
        {selectedDir && phase !== "ready" && includeClear && (
          <Action
            title="Clear Selection"
            icon={Icon.XmarkCircle}
            shortcut={{ modifiers: ["cmd"], key: "backspace" }}
            onAction={clearSelection}
          />
        )}
        {includeChoose && (
          <Action.Push
            title="Choose Folder…"
            icon={Icon.PlusCircle}
            shortcut={{ modifiers: ["cmd"], key: "o" }}
            target={makeChooseFolderTarget()}
          />
        )}
        {phase === "error" && includeRetry && (
          <Action
            title="Retry Scan"
            icon={Icon.ArrowClockwise}
            shortcut={{ modifiers: ["cmd"], key: "r" }}
            onAction={retryScan}
          />
        )}
        <Action
          title={phase === "ready" || phase === "error" ? "Close" : "Cancel Scan"}
          icon={Icon.Xmark}
          style={phase === "ready" || phase === "error" ? Action.Style.Regular : Action.Style.Destructive}
          onAction={() => {
            abortRef.current?.abort();
            popToRoot();
          }}
        />
      </>
    );
  }

  function renderFolderItem(dir: string, kind: "favorite" | "recent" | "custom") {
    const isFavorite = kind === "favorite";
    const isRecent = kind === "recent";
    const isSelected = selectedDir === dir;
    const accessories: List.Item.Accessory[] = [];
    if (isFavorite) {
      accessories.push({ icon: { source: Icon.Star, tintColor: Color.Yellow }, tooltip: "Favorite" });
    } else if (isRecent) {
      accessories.push({ icon: { source: Icon.Clock, tintColor: Color.SecondaryText }, tooltip: "Recent" });
    }
    if (isSelected) {
      accessories.push({
        tag: {
          value: phase === "ready" ? "Ready" : "Selected",
          color: phase === "ready" ? Color.Green : Color.Blue,
        },
      });
    } else if (dir === defaultDir) {
      accessories.push({ tag: "Default" });
    }

    return (
      <List.Item
        key={dir}
        id={dir}
        icon={{ source: Icon.Folder, tintColor: Color.Blue }}
        title={folderLabel(dir)}
        subtitle={tildePath(dir)}
        keywords={[folderLabel(dir), tildePath(dir)]}
        accessories={accessories}
        actions={
          <ActionPanel>
            <Action
              title={phase === "ready" ? "Save PDF" : isSelected ? "Unselect Folder" : "Save When Ready"}
              icon={phase === "ready" ? Icon.Download : isSelected ? Icon.XmarkCircle : Icon.Download}
              onAction={() => void selectOrSaveFolder(dir, true)}
            />
            <Action
              title={isFavorite ? "Remove from Favorites" : "Pin to Favorites"}
              icon={isFavorite ? Icon.StarDisabled : Icon.Star}
              shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
              onAction={() => void toggleFavorite(dir)}
            />
            {isRecent && (
              <Action
                title="Remove from Recent"
                icon={Icon.Trash}
                shortcut={{ modifiers: ["cmd", "shift"], key: "backspace" }}
                onAction={() => void removeRecent(dir)}
              />
            )}
            {commonSecondaryActions({ includeClear: !isSelected })}
          </ActionPanel>
        }
      />
    );
  }

  const statusInfo = getStatusRow(sides, phase, frontCount, backCount, pageCount, error);
  const outputHint = `→ ${resolvedFilename}`;

  return (
    <List
      isLoading={busy}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search favorite folders…"
      navigationTitle={sides === "duplex" ? "Flipside — Two-Sided Scan" : "Flipside — One-Sided Scan"}
      selectedItemId={searchText ? undefined : effectiveSelectedId}
      onSelectionChange={(id) => {
        if (!id || searchText) return;
        if (id !== effectiveSelectedId) {
          userNavigatedRef.current = true;
          setActiveItemId(id);
        }
      }}
    >
      <List.Section title={statusInfo.section}>
        <List.Item
          id="__status__"
          icon={statusInfo.icon}
          title={statusInfo.title}
          subtitle={statusInfo.subtitle}
          accessories={statusInfo.tag ? [{ tag: statusInfo.tag }] : undefined}
          actions={
            <ActionPanel>
              {waiting && (
                <Action
                  title={startNowTitle}
                  icon={Icon.ArrowRight}
                  onAction={() => {
                    proceedCtrlRef.current?.abort();
                  }}
                />
              )}
              {phase === "error" && (
                <Action
                  title="Retry Scan"
                  icon={Icon.ArrowClockwise}
                  shortcut={{ modifiers: ["cmd"], key: "r" }}
                  onAction={retryScan}
                />
              )}
              {phase === "ready" && selectedDir && (
                <Action
                  title={`Save to ${folderLabel(selectedDir)}`}
                  icon={Icon.Download}
                  onAction={() => void selectOrSaveFolder(selectedDir)}
                />
              )}
              {commonSecondaryActions({ includeStartNow: false, includeRetry: false })}
            </ActionPanel>
          }
        />
      </List.Section>

      <List.Section title="Output">
        <List.Item
          id="__rename__"
          icon={{ source: Icon.Pencil, tintColor: Color.SecondaryText }}
          title={resolvedFilename}
          subtitle="Press ↩ or ⌘E to rename"
          keywords={["rename", "file name", "filename", resolvedFilename]}
          accessories={[{ tag: "⌘E Rename" }]}
          actions={
            <ActionPanel>
              <Action.Push title="Rename PDF" icon={Icon.Pencil} target={makeRenameTarget()} />
              {commonSecondaryActions({ includeRename: false })}
            </ActionPanel>
          }
        />
      </List.Section>

      {favorites.length > 0 && (
        <List.Section title="Favorites" subtitle={outputHint}>
          {favorites.map((dir) => renderFolderItem(dir, "favorite"))}
        </List.Section>
      )}

      {recentFolders.length > 0 && (
        <List.Section title="Recent" subtitle={favorites.length === 0 ? outputHint : undefined}>
          {recentFolders.map((dir) => renderFolderItem(dir, "recent"))}
        </List.Section>
      )}

      <List.Section
        title={favorites.length > 0 || recentFolders.length > 0 ? "Other" : "Destinations"}
        subtitle={favorites.length === 0 && recentFolders.length === 0 ? outputHint : undefined}
      >
        {showCustomRow && customDir && renderFolderItem(customDir, "custom")}
        <List.Item
          id="__choose__"
          icon={{ source: Icon.PlusCircle, tintColor: Color.Purple }}
          title="Choose Folder…"
          subtitle="Pick any folder with macOS picker"
          actions={
            <ActionPanel>
              <Action.Push title="Choose Folder…" icon={Icon.PlusCircle} target={makeChooseFolderTarget()} />
              {commonSecondaryActions({ includeChoose: false })}
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}

function getStatusRow(
  sides: Sides,
  phase: Phase,
  frontCount: number,
  backCount: number,
  pageCount: number,
  error?: string,
): {
  section: string;
  icon: List.Item.Props["icon"];
  title: string;
  subtitle?: string;
  tag?: { value: string; color: Color };
} {
  switch (phase) {
    case "preparing":
      return {
        section: "Status",
        icon: { source: Icon.Wifi, tintColor: Color.Blue },
        title: "Finding scanner…",
        tag: { value: "Connecting", color: Color.Blue },
      };
    case "awaiting-load":
      return {
        section: sides === "duplex" ? "Step 1 of 4" : "Step 1 of 2",
        icon: { source: Icon.Document, tintColor: Color.Yellow },
        title: "Load paper — page 1 on top, face up, top edge in",
        subtitle: "Starts automatically",
        tag: { value: "Start Scan Now", color: Color.Yellow },
      };
    case "scanning-fronts": {
      const label = sides === "duplex" ? "Scanning fronts" : "Scanning pages";
      return {
        section: sides === "duplex" ? "Step 1 of 4" : "Step 1 of 2",
        icon: { source: Icon.CircleProgress, tintColor: Color.Blue },
        title: frontCount > 0 ? `${label} (${frontCount} scanned)…` : `${label}…`,
        subtitle: frontCount === 0 ? "First page can take ~10s" : undefined,
        tag: { value: "Scanning", color: Color.Blue },
      };
    }
    case "awaiting-flip":
      return {
        section: "Step 2 of 4",
        icon: { source: Icon.ArrowClockwise, tintColor: Color.Yellow },
        title: "Flip stack left-to-right & reload",
        subtitle: `${frontCount} front${frontCount === 1 ? "" : "s"} scanned`,
        tag: { value: "Start Back Scan Now", color: Color.Yellow },
      };
    case "scanning-backs":
      return {
        section: "Step 3 of 4",
        icon: { source: Icon.CircleProgress, tintColor: Color.Blue },
        title: backCount > 0 ? `Scanning backs (${backCount} scanned)…` : "Scanning backs…",
        subtitle: backCount === 0 ? "First page can take ~10s" : undefined,
        tag: { value: "Scanning", color: Color.Blue },
      };
    case "assembling":
      return {
        section: sides === "duplex" ? "Step 4 of 4" : "Step 2 of 2",
        icon: { source: Icon.Document, tintColor: Color.Purple },
        title: "Building PDF…",
        tag: { value: "Processing", color: Color.Purple },
      };
    case "ready":
      return {
        section: "PDF Ready",
        icon: { source: Icon.CheckCircle, tintColor: Color.Green },
        title: `PDF ready (${pageCount} page${pageCount === 1 ? "" : "s"})`,
        subtitle: "Press ↩ on a folder to save",
        tag: { value: "Ready", color: Color.Green },
      };
    case "error":
      return {
        section: "Scan Failed",
        icon: { source: Icon.ExclamationMark, tintColor: Color.Red },
        title: error ?? "Unknown error.",
        tag: { value: "Retry", color: Color.Red },
      };
  }
}

function ChooseFolderForm({
  defaultDir,
  isReady,
  onModalChange,
  onPick,
}: {
  defaultDir: string;
  isReady: boolean;
  onModalChange: (token: symbol, isOpen: boolean) => void;
  onPick: (dir: string, pin: boolean) => Promise<void>;
}) {
  const { pop } = useNavigation();
  const tokenRef = useRef<symbol>(Symbol("choose-folder"));

  useEffect(() => {
    const token = tokenRef.current;
    onModalChange(token, true);
    return () => onModalChange(token, false);
  }, []);

  const { handleSubmit, itemProps } = useForm<ChooseFolderValues>({
    initialValues: {
      directory: [defaultDir],
      pin: false,
    },
    validation: {
      directory: FormValidation.Required,
    },
    async onSubmit(values) {
      const picked = values.directory[0];
      pop();
      try {
        await onPick(picked, values.pin);
      } finally {
        onModalChange(tokenRef.current, false);
      }
    },
  });

  return (
    <Form
      navigationTitle="Choose Destination Folder"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={isReady ? "Save PDF" : "Save When Ready"}
            icon={Icon.Download}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        title="Folder"
        autoFocus
        allowMultipleSelection={false}
        canChooseDirectories
        canChooseFiles={false}
        {...itemProps.directory}
      />
      <Form.Checkbox title="Favorites" label="Pin this folder to Favorites" {...itemProps.pin} />
    </Form>
  );
}

function RenameFileForm({
  currentName,
  placeholder,
  willSaveImmediately,
  onModalChange,
  onRename,
}: {
  currentName: string;
  placeholder: string;
  willSaveImmediately: boolean;
  onModalChange: (token: symbol, isOpen: boolean) => void;
  onRename: (name: string) => Promise<void>;
}) {
  const { pop } = useNavigation();
  const tokenRef = useRef<symbol>(Symbol("rename-file"));

  useEffect(() => {
    const token = tokenRef.current;
    onModalChange(token, true);
    return () => onModalChange(token, false);
  }, []);

  const { handleSubmit, itemProps } = useForm<RenameFileValues>({
    initialValues: {
      filename: currentName,
    },
    validation: {
      filename: (value) => validateFilename(value ?? ""),
    },
    async onSubmit(values) {
      pop();
      try {
        await onRename(values.filename.trim());
      } finally {
        onModalChange(tokenRef.current, false);
      }
    },
  });

  return (
    <Form
      navigationTitle="Rename PDF"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={willSaveImmediately ? "Save PDF" : "Set File Name"}
            icon={willSaveImmediately ? Icon.Download : Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField title="File Name" placeholder={placeholder} autoFocus {...itemProps.filename} />
    </Form>
  );
}
