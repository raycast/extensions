import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
  type LaunchProps,
} from "@raycast/api";
import { randomUUID } from "node:crypto";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { concealedCopyOptions } from "./lib/clipboard";
import { failureMessage } from "./lib/errors";
import { showSafeFailure } from "./show-safe-failure";
import {
  deleteBatchPreset,
  upsertBatchPreset,
  type BatchFormat,
  type BatchPreset,
  type BatchSettings,
} from "./lib/batch-settings";
import { formatBulkOutput } from "./lib/bulk-format";
import {
  collectBatch,
  pruneBulkSelection,
  regenerateBulkItem,
  regenerateBulkItems,
  resolveBulkConfig,
  supportsPasswordBatch,
  validateBatchSize,
  type BulkItem,
  type BulkSource,
} from "./lib/bulk";
import { readBulkLaunch } from "./lib/launch-context";
import { builtinProfiles, type PasswordProfile } from "./lib/profiles";
import {
  createRaycastBatchStore,
  createRaycastConfigStore,
  createRaycastProfileStore,
  createRaycastVisibilityStore,
} from "./lib/storage";
import { type PasswordConfig } from "./lib/types";
import { interactiveRecovery } from "./lib/validate";
import { createDefaultVisibility, sessionVisibility, visibilityMessage } from "./lib/visibility";
import { type DocumentRevision } from "./lib/versioned-document";
import { PasswordDetail } from "./password-detail";

const BATCH_PRESETS = [2, 5, 10, 25, 50, 100] as const;
const FORMATS: ReadonlyArray<{ value: BatchFormat; title: string }> = [
  { value: "newline", title: "Plain Text, One per Line" },
  { value: "comma", title: "Comma Separated" },
  { value: "space", title: "Space Separated" },
  { value: "custom", title: "Custom Delimiter" },
  { value: "json", title: "JSON Array" },
  { value: "csv", title: "Raw CSV" },
  { value: "csv-safe", title: "Spreadsheet-safe CSV" },
];

export default function Command(props: LaunchProps) {
  const launch = useRef(readBulkLaunch(props.launchContext)).current;
  const { push } = useNavigation();
  const generation = useRef(0);
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<PasswordConfig | null>(null);
  const [profiles, setProfiles] = useState<PasswordProfile[]>([]);
  const [source, setSource] = useState<BulkSource>(
    launch?.kind === "profile" ? { kind: "profile", id: launch.profileId } : { kind: "current" },
  );
  const [count, setCount] = useState(launch?.count ?? 10);
  const [format, setFormat] = useState<BatchFormat>("newline");
  const [delimiter, setDelimiter] = useState("|");
  const [numbering, setNumbering] = useState(false);
  const [visibility, setVisibility] = useState(createDefaultVisibility());
  const [visibilityRevision, setVisibilityRevision] = useState<DocumentRevision>({ tag: "missing" });
  const [visibilityWritable, setVisibilityWritable] = useState(true);
  const [sessionVisible, setSessionVisible] = useState<boolean | null>(null);
  const [itemVisibility, setItemVisibility] = useState<Record<string, boolean>>({});
  const [batchSettings, setBatchSettings] = useState<BatchSettings>({ presets: [] });
  const [batchRevision, setBatchRevision] = useState<DocumentRevision>({ tag: "missing" });
  const [batchWritable, setBatchWritable] = useState(true);
  const [items, setItems] = useState<BulkItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [status, setStatus] = useState<"idle" | "running" | "ready" | "error">("idle");
  const [runId, setRunId] = useState(0);
  const [selectedItemId, setSelectedItemId] = useState("source");
  const didFocusPassword = useRef(false);
  const batchStore = useRef(createRaycastBatchStore());
  const visibilityStore = useRef(createRaycastVisibilityStore());

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const loaded = await createRaycastConfigStore().load();
        const recovery = interactiveRecovery(loaded);
        const profileLoad = await createRaycastProfileStore().load();
        const visibilityLoad = await visibilityStore.current.load();
        const presetLoad = await batchStore.current.load();
        if (!active) {
          return;
        }
        setConfig(launch?.kind === "snapshot" ? launch.config : recovery.config);
        setProfiles(profileLoad.status === "valid" ? profileLoad.profiles : []);
        if (visibilityLoad.status === "valid" || visibilityLoad.status === "missing") {
          setVisibility(visibilityLoad.preferences);
          setVisibilityRevision(visibilityLoad.revision);
          setVisibilityWritable(true);
        } else {
          setVisibilityWritable(false);
        }
        if (presetLoad.status === "valid" || presetLoad.status === "missing") {
          setBatchSettings(presetLoad.settings);
          setBatchRevision(presetLoad.revision);
          setBatchWritable(true);
        } else {
          setBatchWritable(false);
        }
        if (launch?.kind !== "snapshot" && recovery.persistDefaults) {
          await showSafeFailure("Saved settings were unreadable. Defaults are used for this batch only.");
        } else if (launch?.kind !== "snapshot" && recovery.warning) {
          await showSafeFailure(recovery.warning);
        }
      } catch {
        if (active) {
          await showSafeFailure(failureMessage("load"));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [launch]);

  useEffect(() => {
    if (!config) {
      return;
    }
    const current = generation.current + 1;
    generation.current = current;
    let cancelled = false;
    setStatus("running");
    setItems([]);
    const available = [...builtinProfiles(), ...profiles];
    const resolved = resolveBulkConfig(config, available, source);
    if (!resolved || !supportsPasswordBatch(resolved)) {
      setStatus("error");
      setItems([]);
      void showSafeFailure(
        resolved
          ? "Recovery codes stay in Offline Password Generator. Choose Random, Memorable, PIN, or Pattern for a password batch."
          : "That profile is no longer available.",
      );
      return;
    }
    void (async () => {
      const result = await collectBatch({
        config: resolved,
        count,
        isCancelled: () => cancelled || generation.current !== current,
        yieldTurn: () => new Promise((resolve) => setTimeout(resolve, 0)),
      });
      if (cancelled || generation.current !== current) {
        return;
      }
      if (!result.ok) {
        setItems([]);
        setStatus(result.reason === "failed" ? "error" : "idle");
        if (result.reason === "failed") {
          await showSafeFailure(failureMessage("generate"));
        }
        return;
      }
      setItems(result.items);
      setStatus("ready");
    })();
    return () => {
      cancelled = true;
    };
  }, [config, profiles, source, count, runId]);

  useEffect(() => {
    setSelectedIds((current) => pruneBulkSelection(current, items));
    const present = new Set(items.map((item) => item.id));
    setItemVisibility((current) => {
      const next: Record<string, boolean> = {};
      for (const [id, shown] of Object.entries(current)) {
        if (present.has(id)) {
          next[id] = shown;
        }
      }
      return next;
    });
  }, [items]);

  useEffect(() => {
    if (!didFocusPassword.current && items.length > 0) {
      didFocusPassword.current = true;
      setSelectedItemId(items[0].id);
    }
  }, [items]);

  const available = [...builtinProfiles(), ...profiles];
  const batchShown = sessionVisibility(visibility.bulk, sessionVisible);
  const sourceTitle =
    source.kind === "current"
      ? "Current Settings"
      : (available.find((profile) => profile.id === source.id)?.name ?? "Missing profile");

  function itemShown(item: BulkItem): boolean {
    return itemVisibility[item.id] ?? batchShown;
  }

  function detail(item: BulkItem | null): ReactElement {
    return (
      <PasswordDetail
        password={item?.password ?? null}
        visible={item ? itemShown(item) : false}
        result={item?.result ?? null}
        separator={null}
      />
    );
  }

  async function copyPasswords(passwords: readonly string[], title: string): Promise<void> {
    const formatted = formatBulkOutput(passwords, { format, delimiter, numbering });
    if (formatted.text.length === 0) {
      await showSafeFailure(formatted.warnings[0] ?? failureMessage("copy"));
      return;
    }
    try {
      await Clipboard.copy(formatted.text, concealedCopyOptions());
      await showToast({
        style: Toast.Style.Success,
        title,
        message: formatted.warnings[0],
      });
    } catch {
      await showSafeFailure(failureMessage("copy"));
    }
  }

  function resolvedConfig(): PasswordConfig | null {
    if (!config) {
      return null;
    }
    return resolveBulkConfig(config, available, source);
  }

  function toggleSelected(id: string): void {
    setSelectedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  const selectedItems = items.filter((item) => selectedIds.includes(item.id));

  async function savePreset(name: string): Promise<boolean> {
    if (!batchWritable) {
      await showSafeFailure("Batch presets use an unsupported version.");
      return false;
    }
    const preset: BatchPreset = {
      id: randomUUID(),
      name,
      source,
      count,
      format,
      delimiter,
      numbering,
      visible: batchShown,
    };
    const next = upsertBatchPreset(batchSettings, preset);
    if (!next) {
      await showSafeFailure("This batch preset is invalid.");
      return false;
    }
    const saved = await batchStore.current.save(batchRevision, next);
    if (!saved.ok) {
      await showSafeFailure(
        saved.reason === "invalid" ? "This batch preset is invalid." : "Could not save the batch preset.",
      );
      return false;
    }
    setBatchSettings(saved.settings);
    setBatchRevision(saved.revision);
    await showToast({ style: Toast.Style.Success, title: "Batch preset saved" });
    return true;
  }

  return (
    <List
      isLoading={loading || status === "running"}
      isShowingDetail
      filtering={false}
      selectedItemId={selectedItemId}
      onSelectionChange={(id) => {
        if (id) {
          setSelectedItemId(id);
        }
      }}
    >
      <List.Section title="Batch">
        {items.map((item, index) => (
          <List.Item
            key={item.id}
            id={item.id}
            title={`Password ${index + 1}`}
            subtitle={item.result.strength}
            icon={selectedIds.includes(item.id) ? Icon.Checkmark : Icon.Key}
            accessories={selectedIds.includes(item.id) ? [{ tag: "Selected" }] : []}
            detail={detail(item)}
            actions={
              <ActionPanel>
                <Action
                  title="Copy Password"
                  icon={Icon.Clipboard}
                  onAction={() => void copyPasswords([item.password], "Password copied")}
                />
                <Action
                  title="Copy Selected Passwords"
                  icon={Icon.CopyClipboard}
                  onAction={() =>
                    void copyPasswords(
                      selectedItems.map((entry) => entry.password),
                      "Passwords copied",
                    )
                  }
                />
                <Action
                  title="Copy All Passwords"
                  icon={Icon.CopyClipboard}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                  onAction={() =>
                    void copyPasswords(
                      items.map((entry) => entry.password),
                      "Passwords copied",
                    )
                  }
                />
                <Action
                  title={selectedIds.includes(item.id) ? "Deselect Password" : "Select Password"}
                  icon={Icon.Checkmark}
                  onAction={() => toggleSelected(item.id)}
                />
                <Action
                  title="Select All"
                  icon={Icon.CheckCircle}
                  onAction={() => setSelectedIds(items.map((entry) => entry.id))}
                />
                <Action title="Clear Selection" icon={Icon.XMarkCircle} onAction={() => setSelectedIds([])} />
                <Action
                  title="Regenerate Password"
                  icon={Icon.RotateClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={() => {
                    const nextConfig = resolvedConfig();
                    if (!nextConfig) {
                      return;
                    }
                    try {
                      const next = regenerateBulkItem(items, item.id, nextConfig);
                      if (next) {
                        setItems(next);
                      }
                    } catch {
                      void showSafeFailure(failureMessage("generate"));
                    }
                  }}
                />
                <Action
                  title="Regenerate Selected Passwords"
                  icon={Icon.RotateClockwise}
                  onAction={() => {
                    const nextConfig = resolvedConfig();
                    if (!nextConfig || selectedIds.length === 0) {
                      return;
                    }
                    try {
                      const next = regenerateBulkItems(items, selectedIds, nextConfig);
                      if (next) {
                        setItems(next);
                      }
                    } catch {
                      void showSafeFailure(failureMessage("generate"));
                    }
                  }}
                />
                <Action
                  title="Regenerate Batch"
                  icon={Icon.ArrowClockwise}
                  onAction={() => setRunId((value) => value + 1)}
                />
                <Action
                  title={itemShown(item) ? "Hide Password" : "Show Password"}
                  icon={itemShown(item) ? Icon.EyeDisabled : Icon.Eye}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
                  onAction={() => setItemVisibility((current) => ({ ...current, [item.id]: !itemShown(item) }))}
                />
                <Action
                  title={batchShown ? "Hide Passwords" : "Show Passwords"}
                  icon={batchShown ? Icon.EyeDisabled : Icon.Eye}
                  onAction={() => {
                    setSessionVisible(!batchShown);
                    setItemVisibility({});
                  }}
                />
                <Action
                  title="Save Visibility Default"
                  icon={Icon.Gear}
                  onAction={() => {
                    void (async () => {
                      if (!visibilityWritable) {
                        await showSafeFailure(visibilityMessage("read-only"));
                        return;
                      }
                      const saved = await visibilityStore.current.save(visibilityRevision, {
                        ...visibility,
                        bulk: batchShown,
                      });
                      if (!saved.ok) {
                        await showSafeFailure(visibilityMessage(saved.reason));
                        return;
                      }
                      setVisibility(saved.preferences);
                      setVisibilityRevision(saved.revision);
                      setSessionVisible(null);
                      await showToast({ style: Toast.Style.Success, title: "Visibility default saved" });
                    })();
                  }}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Settings">
        <List.Item
          id="source"
          title="Source"
          subtitle={sourceTitle}
          icon={Icon.Layers}
          detail={detail(items[0] ?? null)}
          actions={sourceActions()}
        />
        <List.Item
          id="batch-size"
          title="Batch Size"
          subtitle={`${count} passwords`}
          icon={Icon.Ruler}
          detail={detail(items[0] ?? null)}
          actions={sizeActions()}
        />
        <List.Item
          id="format"
          title="Output Format"
          subtitle={FORMATS.find((item) => item.value === format)?.title ?? format}
          icon={Icon.Text}
          detail={detail(items[0] ?? null)}
          actions={formatActions()}
        />
        <List.Item
          id="numbering"
          title="Numbering"
          subtitle={numbering ? "On" : "Off"}
          icon={Icon.NumberList}
          detail={detail(items[0] ?? null)}
          actions={
            <ActionPanel>
              <Action
                title={numbering ? "Hide Numbering" : "Show Numbering"}
                icon={Icon.NumberList}
                onAction={() => setNumbering((value) => !value)}
              />
            </ActionPanel>
          }
        />
      </List.Section>
      <List.Section title="Presets">
        {batchSettings.presets.length === 0 ? (
          <List.Item id="no-presets" title="No saved batch presets" icon={Icon.Circle} />
        ) : null}
        {batchSettings.presets.map((preset) => (
          <List.Item
            key={preset.id}
            id={preset.id}
            title={preset.name}
            subtitle={`${preset.count} passwords`}
            icon={Icon.Stars}
            detail={detail(items[0] ?? null)}
            actions={
              <ActionPanel>
                <Action title="Use Preset" icon={Icon.Check} onAction={() => applyPreset(preset)} />
                <Action
                  title="Delete Preset"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={() => {
                    void (async () => {
                      const confirmed = await confirmAlert({
                        title: "Delete Batch Preset?",
                        message: "This removes the saved preset. Generated passwords are not stored.",
                        primaryAction: { title: "Delete Preset", style: Alert.ActionStyle.Destructive },
                      });
                      if (!confirmed) {
                        return;
                      }
                      const next = deleteBatchPreset(batchSettings, preset.id);
                      const saved = await batchStore.current.save(batchRevision, next);
                      if (!saved.ok) {
                        await showSafeFailure("Could not save the batch preset.");
                        return;
                      }
                      setBatchSettings(saved.settings);
                      setBatchRevision(saved.revision);
                    })();
                  }}
                />
              </ActionPanel>
            }
          />
        ))}
        <List.Item
          id="save-preset"
          title="Save Batch Preset"
          icon={Icon.SaveDocument}
          actions={
            <ActionPanel>
              <Action
                title="Save Batch Preset"
                icon={Icon.SaveDocument}
                onAction={() => push(<PresetNameForm onSubmit={savePreset} />)}
              />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );

  function applyPreset(preset: BatchPreset): void {
    const presetSource = preset.source;
    if (presetSource.kind === "profile" && !available.some((profile) => profile.id === presetSource.id)) {
      void showSafeFailure("That profile is no longer available.");
      return;
    }
    setSource(preset.source);
    setCount(preset.count);
    setFormat(preset.format);
    setDelimiter(preset.delimiter);
    setNumbering(preset.numbering);
    setSessionVisible(preset.visible);
    setItemVisibility({});
  }

  function sourceActions(): ReactElement {
    return (
      <ActionPanel>
        <ActionPanel.Submenu title="Source" icon={Icon.Layers}>
          <Action title="Current Settings" icon={Icon.Gear} onAction={() => setSource({ kind: "current" })} />
          {available.map((profile) => (
            <Action
              key={profile.id}
              title={profile.name}
              icon={profile.id.startsWith("builtin:") ? Icon.Layers : Icon.Person}
              onAction={() => setSource({ kind: "profile", id: profile.id })}
            />
          ))}
        </ActionPanel.Submenu>
        <Action title="Regenerate Batch" icon={Icon.ArrowClockwise} onAction={() => setRunId((value) => value + 1)} />
      </ActionPanel>
    );
  }

  function sizeActions(): ReactElement {
    return (
      <ActionPanel>
        <ActionPanel.Submenu title="Batch Size" icon={Icon.Ruler}>
          {BATCH_PRESETS.map((preset) => (
            <Action
              key={preset}
              title={`${preset} Passwords`}
              icon={preset === count ? Icon.Checkmark : Icon.Ruler}
              onAction={() => setCount(preset)}
            />
          ))}
          <Action
            title="Custom Batch Size"
            icon={Icon.Pencil}
            onAction={() =>
              push(
                <BatchSizeForm
                  initialValue={count}
                  onSubmit={(value) => {
                    if (validateBatchSize(value)) {
                      setCount(value);
                    }
                  }}
                />,
              )
            }
          />
        </ActionPanel.Submenu>
      </ActionPanel>
    );
  }

  function formatActions(): ReactElement {
    return (
      <ActionPanel>
        <ActionPanel.Submenu title="Output Format" icon={Icon.Text}>
          {FORMATS.map((item) => (
            <Action
              key={item.value}
              title={item.title}
              icon={item.value === format ? Icon.Checkmark : Icon.Text}
              onAction={() => setFormat(item.value)}
            />
          ))}
        </ActionPanel.Submenu>
        <Action
          title="Set Custom Delimiter"
          icon={Icon.Pencil}
          onAction={() => push(<DelimiterForm initialValue={delimiter} onSubmit={setDelimiter} />)}
        />
      </ActionPanel>
    );
  }
}

function BatchSizeForm(props: { initialValue: number; onSubmit: (value: number) => void }) {
  const { pop } = useNavigation();
  const [value, setValue] = useState(String(props.initialValue));
  const parsed = /^[0-9]+$/u.test(value.trim()) ? Number(value.trim()) : Number.NaN;
  const error = validateBatchSize(parsed) ? undefined : "Enter a whole number from 2 to 100.";
  return (
    <Form
      enableDrafts={false}
      navigationTitle="Batch Size"
      actions={
        <ActionPanel>
          <Action
            title="Set Batch Size"
            icon={Icon.Check}
            onAction={() => {
              if (error) {
                return;
              }
              props.onSubmit(parsed);
              pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="batchSize"
        title="Passwords"
        placeholder="10"
        value={value}
        error={error}
        info="Whole number from 2 to 100."
        autoFocus
        onChange={setValue}
      />
    </Form>
  );
}

function DelimiterForm(props: { initialValue: string; onSubmit: (value: string) => void }) {
  const { pop } = useNavigation();
  const [value, setValue] = useState(props.initialValue);
  const length = Array.from(value).length;
  const error =
    length < 1 || length > 16 || [...value].some((character) => character.charCodeAt(0) < 0x20)
      ? "Enter 1 to 16 visible characters."
      : undefined;
  return (
    <Form
      enableDrafts={false}
      navigationTitle="Delimiter"
      actions={
        <ActionPanel>
          <Action
            title="Set Delimiter"
            icon={Icon.Check}
            onAction={() => {
              if (error) {
                return;
              }
              props.onSubmit(value);
              pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="delimiter"
        title="Delimiter"
        placeholder="|"
        value={value}
        error={error}
        info="Used by the custom plain-text format. A password that contains it can be ambiguous."
        autoFocus
        onChange={setValue}
      />
    </Form>
  );
}

function PresetNameForm(props: { onSubmit: (name: string) => Promise<boolean> }) {
  const { pop } = useNavigation();
  const [value, setValue] = useState("");
  const trimmed = value.trim();
  const error =
    trimmed.length === 0 || Array.from(trimmed).length > 40
      ? "Enter a preset name from 1 to 40 characters."
      : undefined;
  return (
    <Form
      enableDrafts={false}
      navigationTitle="Batch Preset"
      actions={
        <ActionPanel>
          <Action
            title="Save Batch Preset"
            icon={Icon.Check}
            onAction={() => {
              if (error) {
                return;
              }
              void props.onSubmit(trimmed).then((saved) => {
                if (saved) {
                  pop();
                }
              });
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="presetName"
        title="Name"
        placeholder="Travel"
        value={value}
        error={value.length === 0 ? undefined : error}
        autoFocus
        onChange={setValue}
      />
    </Form>
  );
}
