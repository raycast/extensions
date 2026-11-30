import {
  Action,
  ActionPanel,
  Clipboard,
  Form,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { concealedCopyOptions } from "./lib/clipboard";
import { failureMessage } from "./lib/errors";
import {
  collectBatch,
  regenerateBulkItem,
  resolveBulkConfig,
  validateBatchSize,
  type BulkItem,
  type BulkSource,
} from "./lib/bulk";
import { builtinProfiles, type PasswordProfile } from "./lib/profiles";
import { createRaycastConfigStore, createRaycastProfileStore } from "./lib/storage";
import { type PasswordConfig } from "./lib/types";
import { interactiveRecovery } from "./lib/validate";
import { PasswordDetail } from "./password-detail";

const BATCH_PRESETS = [2, 5, 10, 25, 50, 100] as const;

export default function Command() {
  const { push } = useNavigation();
  const generation = useRef(0);
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<PasswordConfig | null>(null);
  const [profiles, setProfiles] = useState<PasswordProfile[]>([]);
  const [source, setSource] = useState<BulkSource>({ kind: "current" });
  const [count, setCount] = useState(10);
  const [visible, setVisible] = useState(true);
  const [items, setItems] = useState<BulkItem[]>([]);
  const [status, setStatus] = useState<"idle" | "running" | "ready" | "error">("idle");
  const [runId, setRunId] = useState(0);
  const [selectedItemId, setSelectedItemId] = useState("source");
  const didFocusPassword = useRef(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const loaded = await createRaycastConfigStore().load();
        const recovery = interactiveRecovery(loaded);
        const profileLoad = await createRaycastProfileStore().load();
        if (!active) {
          return;
        }
        setConfig(recovery.config);
        setProfiles(profileLoad.status === "valid" ? profileLoad.profiles : []);
        if (recovery.persistDefaults) {
          await showToast({
            style: Toast.Style.Failure,
            title: "Saved settings were unreadable. Defaults are used for this batch only.",
          });
        } else if (recovery.warning) {
          await showToast({ style: Toast.Style.Failure, title: recovery.warning });
        }
      } catch {
        if (active) {
          await showToast({ style: Toast.Style.Failure, title: failureMessage("load") });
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
  }, []);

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
    if (!resolved) {
      setStatus("error");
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
          await showToast({ style: Toast.Style.Failure, title: failureMessage("generate") });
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
    if (!didFocusPassword.current && items.length > 0) {
      didFocusPassword.current = true;
      setSelectedItemId(items[0].id);
      return;
    }
    if (items.length === 0 || selectedItemId === "source" || selectedItemId === "batch-size") {
      return;
    }
    if (!items.some((item) => item.id === selectedItemId)) {
      setSelectedItemId(items[0].id);
    }
  }, [items, selectedItemId]);

  const selected = items.find((item) => item.id === selectedItemId) ?? items[0] ?? null;
  const available = [...builtinProfiles(), ...profiles];
  const sourceTitle =
    source.kind === "current"
      ? "Current Settings"
      : (available.find((profile) => profile.id === source.id)?.name ?? "Profile");

  function detail(item: BulkItem | null): ReactElement {
    return (
      <PasswordDetail
        password={item?.password ?? null}
        visible={visible}
        result={item?.result ?? null}
        separator={null}
      />
    );
  }

  async function copyText(text: string, title: string): Promise<void> {
    try {
      await Clipboard.copy(text, concealedCopyOptions());
      await showToast({ style: Toast.Style.Success, title });
    } catch {
      await showToast({ style: Toast.Style.Failure, title: failureMessage("copy") });
    }
  }

  function resolvedConfig(): PasswordConfig | null {
    if (!config) {
      return null;
    }
    return resolveBulkConfig(config, available, source);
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
            icon={Icon.Key}
            detail={detail(item)}
            actions={
              <ActionPanel>
                <Action
                  title="Copy Password"
                  icon={Icon.Clipboard}
                  onAction={() => void copyText(item.password, "Password copied")}
                />
                <Action
                  title="Copy All Passwords"
                  icon={Icon.CopyClipboard}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                  onAction={() => void copyText(items.map((entry) => entry.password).join("\n"), "Passwords copied")}
                />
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
                      void showToast({ style: Toast.Style.Failure, title: failureMessage("generate") });
                    }
                  }}
                />
                <Action
                  title="Regenerate Batch"
                  icon={Icon.ArrowClockwise}
                  onAction={() => setRunId((value) => value + 1)}
                />
                <Action
                  title={visible ? "Hide Passwords" : "Show Passwords"}
                  icon={visible ? Icon.EyeDisabled : Icon.Eye}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
                  onAction={() => setVisible((value) => !value)}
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
          detail={detail(selected)}
          actions={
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
              <Action
                title="Regenerate Batch"
                icon={Icon.ArrowClockwise}
                onAction={() => setRunId((value) => value + 1)}
              />
            </ActionPanel>
          }
        />
        <List.Item
          id="batch-size"
          title="Batch Size"
          subtitle={`${count} passwords`}
          icon={Icon.Ruler}
          detail={detail(selected)}
          actions={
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
              <Action
                title="Regenerate Batch"
                icon={Icon.ArrowClockwise}
                onAction={() => setRunId((value) => value + 1)}
              />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}

function BatchSizeForm(props: { initialValue: number; onSubmit: (value: number) => void }) {
  const { pop } = useNavigation();
  const [value, setValue] = useState(String(props.initialValue));
  const parsed = /^[0-9]+$/.test(value.trim()) ? Number(value.trim()) : Number.NaN;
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
