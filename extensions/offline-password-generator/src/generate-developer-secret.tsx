import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  closeMainWindow,
  Color,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  List,
  showHUD,
  showToast,
  Toast,
  useNavigation,
  type Image,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { DeveloperSecretDetail } from "./developer-secret-detail";
import { createActionGate, type ActionGate } from "./lib/actions";
import { concealedCopyOptions } from "./lib/clipboard";
import {
  activeBatchSize,
  clampSecretIndex,
  developerKindTitle,
  visibleDeveloperRowIds,
} from "./lib/developer-controls";
import {
  createDeveloperSession,
  presentDeveloperBatch,
  presentDeveloperSecret,
  regenerateActiveKind,
  regenerateDeveloperSecret,
  selectDeveloperKind,
  updateAesBits,
  updateAesPresentation,
  updateApplicationBytes,
  updateApplicationPreset,
  updateApplicationPresentation,
  updateBatchSize,
  updateTokenCustomBytes,
  updateTokenPresentation,
  updateTokenSize,
  updateUuidPresentation,
  updateUuidVersion,
  type DeveloperSession,
  type PresentedSecret,
} from "./lib/developer-session";
import {
  AES_BIT_PRESETS,
  APPLICATION_PRESETS,
  createDefaultDeveloperSettings,
  MAX_BATCH_SIZE,
  MAX_TOKEN_BYTES,
  MIN_BATCH_SIZE,
  MIN_TOKEN_BYTES,
  nextDeveloperSize,
  TOKEN_BIT_PRESETS,
  applicationMinimumBytes,
  type ApplicationPreset,
  type DeveloperKind,
  type DeveloperSettings,
} from "./lib/developer-settings";
import { type ByteEncoding } from "./lib/encoding";
import { type SecretFormat } from "./lib/format-secret";
import { createRaycastDeveloperStore, createRaycastVisibilityStore } from "./lib/storage";
import { visibilityMessage } from "./lib/visibility";
import { showSafeFailure } from "./show-safe-failure";

const PASTE_SHORTCUT: Keyboard.Shortcut = { modifiers: ["cmd", "shift"], key: "return" };
const BATCH_PRESETS = [1, 2, 5, 10, 20] as const;
const BYTE_PRESETS = [16, 24, 32, 48, 64, 128] as const;

type LoadStatus = "missing" | "valid" | "corrupt" | "unsupported-version";

export default function Command(): ReactElement {
  const store = useRef(createRaycastDeveloperStore());
  const visibilityStore = useRef(createRaycastVisibilityStore());
  const [visibilityWritable, setVisibilityWritable] = useState(true);
  const gate = useRef(createActionGate());
  const sessionRef = useRef<DeveloperSession | null>(null);
  const writableRef = useRef(false);
  const secretIndexRef = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unsavedRef = useRef(false);
  const [session, setSession] = useState<DeveloperSession | null>(null);
  const [visible, setVisible] = useState(false);
  const [selectedId, setSelectedId] = useState("secret-0");
  const [status, setStatus] = useState<LoadStatus>("missing");
  const { push } = useNavigation();
  const { data: loaded, isLoading } = usePromise(async () => store.current.load());

  useEffect(() => {
    let active = true;
    void visibilityStore.current.load().then((loadedVisibility) => {
      if (!active) {
        return;
      }
      if (loadedVisibility.status === "valid" || loadedVisibility.status === "missing") {
        setVisible(loadedVisibility.preferences.developer);
        setVisibilityWritable(true);
      } else {
        setVisible(false);
        setVisibilityWritable(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
      const latest = sessionRef.current;
      if (!writableRef.current || !unsavedRef.current || latest === null) {
        return;
      }
      void store.current.save(latest.settings).then((saved) => {
        if (!saved.ok) {
          void showSafeFailure("Could not save developer settings.");
        }
      });
    };
  }, []);

  useEffect(() => {
    if (loaded === undefined) {
      return;
    }
    let cancelled = false;
    const settings =
      loaded.status === "valid" || loaded.status === "missing" ? loaded.settings : createDefaultDeveloperSettings();
    writableRef.current = loaded.status === "valid" || loaded.status === "missing";
    setStatus(loaded.status);
    try {
      const created = createDeveloperSession(settings);
      if (!cancelled) {
        sessionRef.current = created;
        setSession(created);
      }
    } catch {
      void showSafeFailure("Could not generate a secret.");
    }
    if (loaded.status === "corrupt") {
      void showSafeFailure("Saved developer settings are unreadable.");
    } else if (loaded.status === "unsupported-version") {
      void showSafeFailure("Saved developer settings use an unsupported version.");
    }
    return () => {
      cancelled = true;
    };
  }, [loaded]);

  function commit(next: DeveloperSession): void {
    gate.current.invalidate();
    sessionRef.current = next;
    setSession(next);
    secretIndexRef.current = clampSecretIndex(secretIndexRef.current, activeBatchSize(next.settings));
    setSelectedId((current) => {
      const ids = visibleDeveloperRowIds(next.settings);
      if (current.startsWith("secret-") && !ids.includes(current)) {
        secretIndexRef.current = 0;
        return "secret-0";
      }
      return ids.includes(current) ? current : "kind";
    });
    if (!writableRef.current) {
      return;
    }
    unsavedRef.current = true;
    if (timer.current) {
      clearTimeout(timer.current);
    }
    timer.current = setTimeout(() => {
      timer.current = null;
      void writeLatest().then((saved) => {
        if (!saved) {
          void showSafeFailure("Could not save developer settings.");
        }
      });
    }, 200);
  }

  async function writeLatest(): Promise<boolean> {
    const latest = sessionRef.current;
    if (!writableRef.current || latest === null) {
      return true;
    }
    const snapshot = latest.settings;
    const saved = await store.current.save(snapshot);
    if (!saved.ok) {
      unsavedRef.current = true;
      return false;
    }
    if (sessionRef.current?.settings === snapshot) {
      unsavedRef.current = false;
    }
    return true;
  }

  function tryCommit(update: () => DeveloperSession): void {
    const current = sessionRef.current;
    if (current === null) {
      return;
    }
    try {
      commit(update());
    } catch {
      void showSafeFailure("Could not generate a secret.");
    }
  }

  async function flush(token: number): Promise<boolean> {
    if (!gate.current.isCurrent(token)) {
      return false;
    }
    if (!writableRef.current) {
      return true;
    }
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const saved = await writeLatest();
    return gate.current.isCurrent(token) && saved;
  }

  function presented(index: number): PresentedSecret | null {
    const current = sessionRef.current;
    return current === null ? null : presentDeveloperSecret(current, index);
  }

  function copyValue(read: () => string | null, close: boolean): void {
    void gate.current.run(async (token) => {
      const value = read();
      if (!gate.current.isCurrent(token) || value === null) {
        return;
      }
      if (!(await flush(token))) {
        await showSafeFailure("Could not save developer settings.");
        return;
      }
      const latest = read();
      if (!gate.current.isCurrent(token) || latest === null || latest !== value) {
        return;
      }
      try {
        await Clipboard.copy(latest, concealedCopyOptions());
      } catch {
        await showSafeFailure("Could not copy the secret.");
        return;
      }
      if (!close || !gate.current.isCurrent(token)) {
        return;
      }
      await closeMainWindow();
      await showHUD("Secret copied");
    });
  }

  function copyIndex(index: number, close: boolean): void {
    copyValue(() => presented(index)?.formatted ?? null, close);
  }

  function pasteIndex(index: number): void {
    const read = (): string | null => presented(index)?.formatted ?? null;
    void gate.current.run(async (token) => {
      const value = read();
      if (!gate.current.isCurrent(token) || value === null) {
        return;
      }
      if (!(await flush(token))) {
        await showSafeFailure("Could not save developer settings.");
        return;
      }
      const latest = read();
      if (!gate.current.isCurrent(token) || latest === null || latest !== value) {
        return;
      }
      try {
        await Clipboard.paste(latest);
      } catch {
        await showSafeFailure("Could not paste the secret.");
      }
    });
  }

  function regenerate(index: number | "all"): void {
    void gate.current.run(async (token) => {
      const current = sessionRef.current;
      if (!gate.current.isCurrent(token) || current === null) {
        return;
      }
      try {
        const next = index === "all" ? regenerateActiveKind(current) : regenerateDeveloperSecret(current, index);
        if (!gate.current.isCurrent(token)) {
          return;
        }
        commit(next);
      } catch {
        await showSafeFailure("Could not generate a secret.");
      }
    });
  }

  function copyAndRegenerate(index: number): void {
    const read = (): string | null => presented(index)?.formatted ?? null;
    void gate.current.run(async (token) => {
      const value = read();
      if (!gate.current.isCurrent(token) || value === null) {
        return;
      }
      if (!(await flush(token))) {
        await showSafeFailure("Could not save developer settings.");
        return;
      }
      const latest = read();
      if (!gate.current.isCurrent(token) || latest === null || latest !== value) {
        return;
      }
      try {
        await Clipboard.copy(latest, concealedCopyOptions());
      } catch {
        await showSafeFailure("Could not copy the secret.");
        return;
      }
      if (!gate.current.isCurrent(token) || sessionRef.current === null) {
        return;
      }
      try {
        commit(regenerateDeveloperSecret(sessionRef.current, index));
      } catch {
        await showSafeFailure("Could not generate a secret.");
        return;
      }
      await showToast({ style: Toast.Style.Success, title: "Secret copied" });
    });
  }

  async function resetSettings(): Promise<void> {
    if (status === "unsupported-version") {
      await showSafeFailure("Saved developer settings use an unsupported version.");
      return;
    }
    const confirmed = await confirmAlert({
      title: "Reset Developer Settings?",
      message:
        "Token, UUID, key, and application settings return to their defaults. Passwords and profiles stay as they are.",
      primaryAction: { title: "Reset Developer Settings", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) {
      return;
    }
    if (status === "corrupt") {
      const reset = await store.current.resetCorrupt(true);
      if (!reset.ok) {
        await showSafeFailure("Could not save developer settings.");
        return;
      }
      writableRef.current = true;
      setStatus("valid");
      tryCommit(() => createDeveloperSession(reset.settings));
      setVisible(false);
      return;
    }
    try {
      const next = createDeveloperSession(createDefaultDeveloperSettings());
      const saved = await store.current.save(next.settings);
      if (!saved.ok) {
        await showSafeFailure("Could not save developer settings.");
        return;
      }
      writableRef.current = true;
      setVisible(false);
      commit(next);
    } catch {
      await showSafeFailure("Could not generate a secret.");
    }
  }

  if (session === null) {
    return <List isLoading={isLoading || loaded === undefined} />;
  }

  const settings = session.settings;
  const batchSize =
    settings.kind === "token"
      ? settings.tokenMode.batchSize
      : settings.kind === "uuid"
        ? settings.uuidMode.batchSize
        : settings.kind === "aes"
          ? settings.aesMode.batchSize
          : settings.applicationMode.batchSize;
  const selectedSecret = selectedId.startsWith("secret-")
    ? Number(selectedId.slice("secret-".length))
    : secretIndexRef.current;
  const detailFor = (index: number): ReactElement => (
    <DeveloperSecretDetail secret={presentDeveloperSecret(session, index)} visible={visible} />
  );
  const controls: CommandControls = {
    gate: gate.current,
    visible,
    session,
    secretIndex: Number.isInteger(selectedSecret) ? selectedSecret : 0,
    decreased: nextDeveloperSize(settings, -1) !== null,
    increased: nextDeveloperSize(settings, 1) !== null,
    onCopy: copyIndex,
    onCopyAll: () =>
      copyValue(() => {
        const current = sessionRef.current;
        return current === null ? null : presentDeveloperBatch(current);
      }, true),
    onPaste: pasteIndex,
    onRegenerate: regenerate,
    onCopyAndRegenerate: copyAndRegenerate,
    onToggleVisibility: () => setVisible((current) => !current),
    onSaveVisibility: () => {
      void (async () => {
        if (!visibilityWritable) {
          await showSafeFailure(visibilityMessage("read-only"));
          return;
        }
        const loadedVisibility = await visibilityStore.current.load();
        if (loadedVisibility.status !== "valid" && loadedVisibility.status !== "missing") {
          await showSafeFailure(
            visibilityMessage(loadedVisibility.status === "unsupported-version" ? "read-only" : "corrupt"),
          );
          return;
        }
        const saved = await visibilityStore.current.save(loadedVisibility.revision, {
          ...loadedVisibility.preferences,
          developer: visible,
        });
        if (!saved.ok) {
          await showSafeFailure(visibilityMessage(saved.reason));
          return;
        }
        await showToast({ style: Toast.Style.Success, title: "Visibility default saved" });
      })();
    },
    onDecrease: () => {
      const next = nextDeveloperSize(sessionRef.current?.settings ?? settings, -1);
      if (next) {
        tryCommit(() => applySize(sessionRef.current ?? session, next));
      }
    },
    onIncrease: () => {
      const next = nextDeveloperSize(sessionRef.current?.settings ?? settings, 1);
      if (next) {
        tryCommit(() => applySize(sessionRef.current ?? session, next));
      }
    },
    onReset: () => void resetSettings(),
  };

  return (
    <List
      isLoading={isLoading}
      isShowingDetail
      filtering
      searchBarPlaceholder="Search settings"
      selectedItemId={selectedId}
      onSelectionChange={(id) => {
        if (!id || !visibleDeveloperRowIds(settings).includes(id)) {
          return;
        }
        if (id.startsWith("secret-")) {
          secretIndexRef.current = Number(id.slice("secret-".length));
        }
        setSelectedId(id);
      }}
    >
      <List.Section title="Secret">
        {Array.from({ length: batchSize }, (_, index) => (
          <List.Item
            key={index}
            id={`secret-${index}`}
            title={batchSize === 1 ? "Secret" : `Secret ${index + 1}`}
            subtitle={visible ? "Visible" : "Hidden"}
            icon={Icon.Key}
            detail={detailFor(index)}
            actions={
              <ActionPanel>
                <CopyAction controls={controls} index={index} />
                <CopyAction controls={controls} index={index} />
                <SharedActions controls={controls} includeCopy={false} index={index} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Settings">
        <SettingRow
          id="kind"
          title="Type"
          subtitle={status === "valid" || status === "missing" ? developerKindTitle(settings.kind) : "Not saved"}
          icon={kindIcon(settings.kind)}
          detail={detailFor(controls.secretIndex)}
          actions={
            <ActionPanel.Submenu title="Type" icon={kindIcon(settings.kind)}>
              {(["token", "uuid", "aes", "application"] as const).map((kind) => (
                <ChoiceAction
                  key={kind}
                  title={developerKindTitle(kind)}
                  icon={kindIcon(kind)}
                  selected={settings.kind === kind}
                  onSelect={() => commit(selectDeveloperKind(session, kind))}
                />
              ))}
            </ActionPanel.Submenu>
          }
          controls={controls}
        />
        {settings.kind === "token" ? (
          <TokenRows
            session={session}
            controls={controls}
            detail={detailFor(controls.secretIndex)}
            onCommit={tryCommit}
            onPush={push}
          />
        ) : null}
        {settings.kind === "uuid" ? (
          <UuidRows
            session={session}
            controls={controls}
            detail={detailFor(controls.secretIndex)}
            onCommit={tryCommit}
          />
        ) : null}
        {settings.kind === "aes" ? (
          <AesRows
            session={session}
            controls={controls}
            detail={detailFor(controls.secretIndex)}
            onCommit={tryCommit}
          />
        ) : null}
        {settings.kind === "application" ? (
          <ApplicationRows
            session={session}
            controls={controls}
            detail={detailFor(controls.secretIndex)}
            onCommit={tryCommit}
            onPush={push}
          />
        ) : null}
        <FormatRows
          session={session}
          controls={controls}
          detail={detailFor(controls.secretIndex)}
          onCommit={commit}
          onPush={push}
        />
        <SettingRow
          id="batch"
          title="Batch Size"
          subtitle={String(batchSize)}
          icon={Icon.List}
          detail={detailFor(controls.secretIndex)}
          actions={
            <ActionPanel.Submenu title="Batch Size" icon={Icon.List}>
              {BATCH_PRESETS.map((count) => (
                <ChoiceAction
                  key={count}
                  title={count === 1 ? "1 secret" : `${count} secrets`}
                  selected={batchSize === count}
                  onSelect={() => tryCommit(() => updateBatchSize(session, count))}
                />
              ))}
              <Action
                title="Custom Batch Size"
                icon={Icon.Pencil}
                onAction={() =>
                  push(
                    <NumberForm
                      navigationTitle="Batch Size"
                      fieldTitle="Batch Size"
                      actionTitle="Set Batch Size"
                      minimum={MIN_BATCH_SIZE}
                      maximum={MAX_BATCH_SIZE}
                      initialValue={batchSize}
                      onSubmit={(count) => tryCommit(() => updateBatchSize(sessionRef.current ?? session, count))}
                    />,
                  )
                }
              />
            </ActionPanel.Submenu>
          }
          controls={controls}
        />
      </List.Section>
    </List>
  );
}

function TokenRows(props: {
  session: DeveloperSession;
  controls: CommandControls;
  detail: ReactElement;
  onCommit: (update: () => DeveloperSession) => void;
  onPush: (element: ReactElement) => void;
}): ReactElement {
  const mode = props.session.settings.tokenMode;
  return (
    <>
      <SettingRow
        id="size"
        title="Size"
        subtitle={mode.size === "custom" ? `${mode.customBytes} bytes` : `${mode.size} bits`}
        icon={Icon.Ruler}
        detail={props.detail}
        controls={props.controls}
        actions={
          <ActionPanel.Submenu title="Size" icon={Icon.Ruler}>
            {TOKEN_BIT_PRESETS.map((bits) => (
              <ChoiceAction
                key={bits}
                title={`${bits} bits`}
                selected={mode.size === bits}
                onSelect={() => props.onCommit(() => updateTokenSize(props.session, bits))}
              />
            ))}
            <Action
              title="Custom Byte Length"
              icon={Icon.Pencil}
              onAction={() =>
                props.onPush(
                  <NumberForm
                    navigationTitle="Custom Byte Length"
                    fieldTitle="Bytes"
                    actionTitle="Set Byte Length"
                    minimum={MIN_TOKEN_BYTES}
                    maximum={MAX_TOKEN_BYTES}
                    initialValue={mode.customBytes}
                    onSubmit={(bytes) => props.onCommit(() => updateTokenCustomBytes(props.session, bytes))}
                  />,
                )
              }
            />
          </ActionPanel.Submenu>
        }
      />
      <EncodingRows
        encoding={mode.encoding}
        hexUppercase={mode.hexUppercase}
        base64Padding={mode.base64Padding}
        detail={props.detail}
        controls={props.controls}
        onEncoding={(encoding) => props.onCommit(() => updateTokenPresentation(props.session, { encoding }))}
        onHex={() => props.onCommit(() => updateTokenPresentation(props.session, { hexUppercase: !mode.hexUppercase }))}
        onPadding={() =>
          props.onCommit(() => updateTokenPresentation(props.session, { base64Padding: !mode.base64Padding }))
        }
      />
    </>
  );
}

function UuidRows(props: {
  session: DeveloperSession;
  controls: CommandControls;
  detail: ReactElement;
  onCommit: (update: () => DeveloperSession) => void;
}): ReactElement {
  const mode = props.session.settings.uuidMode;
  return (
    <>
      <SettingRow
        id="version"
        title="Version"
        subtitle={mode.version === "v4" ? "UUID v4" : "UUID v7"}
        icon={Icon.Fingerprint}
        detail={props.detail}
        controls={props.controls}
        actions={
          <ActionPanel.Submenu title="Version" icon={Icon.Fingerprint}>
            <ChoiceAction
              title="UUID v4"
              selected={mode.version === "v4"}
              onSelect={() => props.onCommit(() => updateUuidVersion(props.session, "v4"))}
            />
            <ChoiceAction
              title="UUID v7"
              selected={mode.version === "v7"}
              onSelect={() => props.onCommit(() => updateUuidVersion(props.session, "v7"))}
            />
          </ActionPanel.Submenu>
        }
      />
      <ToggleRow
        id="uppercase"
        title="Uppercase"
        enabled={mode.uppercase}
        detail={props.detail}
        controls={props.controls}
        onToggle={() => props.onCommit(() => updateUuidPresentation(props.session, { uppercase: !mode.uppercase }))}
      />
      <ToggleRow
        id="hyphens"
        title="Hyphens"
        enabled={mode.hyphens}
        detail={props.detail}
        controls={props.controls}
        onToggle={() => props.onCommit(() => updateUuidPresentation(props.session, { hyphens: !mode.hyphens }))}
      />
      <ToggleRow
        id="braces"
        title="Braces"
        enabled={mode.braces}
        detail={props.detail}
        controls={props.controls}
        onToggle={() => props.onCommit(() => updateUuidPresentation(props.session, { braces: !mode.braces }))}
      />
    </>
  );
}

function AesRows(props: {
  session: DeveloperSession;
  controls: CommandControls;
  detail: ReactElement;
  onCommit: (update: () => DeveloperSession) => void;
}): ReactElement {
  const mode = props.session.settings.aesMode;
  return (
    <>
      <SettingRow
        id="size"
        title="Key Size"
        subtitle={`AES-${mode.bits}`}
        icon={Icon.Ruler}
        detail={props.detail}
        controls={props.controls}
        actions={
          <ActionPanel.Submenu title="Key Size" icon={Icon.Ruler}>
            {AES_BIT_PRESETS.map((bits) => (
              <ChoiceAction
                key={bits}
                title={`AES-${bits}`}
                selected={mode.bits === bits}
                onSelect={() => props.onCommit(() => updateAesBits(props.session, bits))}
              />
            ))}
          </ActionPanel.Submenu>
        }
      />
      <EncodingRows
        encoding={mode.encoding}
        hexUppercase={mode.hexUppercase}
        base64Padding={mode.base64Padding}
        detail={props.detail}
        controls={props.controls}
        onEncoding={(encoding) => props.onCommit(() => updateAesPresentation(props.session, { encoding }))}
        onHex={() => props.onCommit(() => updateAesPresentation(props.session, { hexUppercase: !mode.hexUppercase }))}
        onPadding={() =>
          props.onCommit(() => updateAesPresentation(props.session, { base64Padding: !mode.base64Padding }))
        }
      />
    </>
  );
}

function ApplicationRows(props: {
  session: DeveloperSession;
  controls: CommandControls;
  detail: ReactElement;
  onCommit: (update: () => DeveloperSession) => void;
  onPush: (element: ReactElement) => void;
}): ReactElement {
  const mode = props.session.settings.applicationMode;
  const minimum = applicationMinimumBytes(mode.preset);
  return (
    <>
      <SettingRow
        id="preset"
        title="Preset"
        subtitle={presetTitle(mode.preset)}
        icon={Icon.Layers}
        detail={props.detail}
        controls={props.controls}
        actions={
          <ActionPanel.Submenu title="Preset" icon={Icon.Layers}>
            {APPLICATION_PRESETS.map((preset) => (
              <ChoiceAction
                key={preset}
                title={presetTitle(preset)}
                selected={mode.preset === preset}
                onSelect={() => props.onCommit(() => updateApplicationPreset(props.session, preset))}
              />
            ))}
          </ActionPanel.Submenu>
        }
      />
      <SettingRow
        id="size"
        title="Size"
        subtitle={`${mode.bytes} bytes`}
        icon={Icon.Ruler}
        detail={props.detail}
        controls={props.controls}
        actions={
          <ActionPanel.Submenu title="Size" icon={Icon.Ruler}>
            {BYTE_PRESETS.filter((bytes) => bytes >= minimum).map((bytes) => (
              <ChoiceAction
                key={bytes}
                title={`${bytes} bytes`}
                selected={mode.bytes === bytes}
                onSelect={() => props.onCommit(() => updateApplicationBytes(props.session, bytes))}
              />
            ))}
            <Action
              title="Custom Byte Length"
              icon={Icon.Pencil}
              onAction={() =>
                props.onPush(
                  <NumberForm
                    navigationTitle="Custom Byte Length"
                    fieldTitle="Bytes"
                    actionTitle="Set Byte Length"
                    minimum={minimum}
                    maximum={MAX_TOKEN_BYTES}
                    initialValue={mode.bytes}
                    onSubmit={(bytes) => props.onCommit(() => updateApplicationBytes(props.session, bytes))}
                  />,
                )
              }
            />
          </ActionPanel.Submenu>
        }
      />
      <EncodingRows
        encoding={mode.encoding}
        hexUppercase={mode.hexUppercase}
        base64Padding={mode.base64Padding}
        detail={props.detail}
        controls={props.controls}
        onEncoding={(encoding) => props.onCommit(() => updateApplicationPresentation(props.session, { encoding }))}
        onHex={() =>
          props.onCommit(() => updateApplicationPresentation(props.session, { hexUppercase: !mode.hexUppercase }))
        }
        onPadding={() =>
          props.onCommit(() => updateApplicationPresentation(props.session, { base64Padding: !mode.base64Padding }))
        }
      />
    </>
  );
}

function EncodingRows(props: {
  encoding: ByteEncoding;
  hexUppercase: boolean;
  base64Padding: boolean;
  detail: ReactElement;
  controls: CommandControls;
  onEncoding: (encoding: ByteEncoding) => void;
  onHex: () => void;
  onPadding: () => void;
}): ReactElement {
  return (
    <>
      <SettingRow
        id="encoding"
        title="Encoding"
        subtitle={encodingTitle(props.encoding)}
        icon={Icon.Text}
        detail={props.detail}
        controls={props.controls}
        actions={
          <ActionPanel.Submenu title="Encoding" icon={Icon.Text}>
            {(["hex", "base64", "base64url"] as const).map((encoding) => (
              <ChoiceAction
                key={encoding}
                title={encodingTitle(encoding)}
                selected={props.encoding === encoding}
                onSelect={() => props.onEncoding(encoding)}
              />
            ))}
          </ActionPanel.Submenu>
        }
      />
      {props.encoding === "hex" ? (
        <ToggleRow
          id="hex-case"
          title="Uppercase Hex"
          enabled={props.hexUppercase}
          detail={props.detail}
          controls={props.controls}
          onToggle={props.onHex}
        />
      ) : (
        <ToggleRow
          id="padding"
          title="Padding"
          enabled={props.base64Padding}
          detail={props.detail}
          controls={props.controls}
          onToggle={props.onPadding}
        />
      )}
    </>
  );
}

function FormatRows(props: {
  session: DeveloperSession;
  controls: CommandControls;
  detail: ReactElement;
  onCommit: (next: DeveloperSession) => void;
  onPush: (element: ReactElement) => void;
}): ReactElement {
  const mode = activeMode(props.session.settings);
  return (
    <>
      <SettingRow
        id="format"
        title="Format"
        subtitle={formatTitle(mode.format)}
        icon={Icon.Document}
        detail={props.detail}
        controls={props.controls}
        actions={
          <ActionPanel.Submenu title="Format" icon={Icon.Document}>
            {(["plain", "json", "yaml", "env", "shell"] as const).map((format) => (
              <ChoiceAction
                key={format}
                title={formatTitle(format)}
                selected={mode.format === format}
                onSelect={() => {
                  const next = applyFormat(props.session, { format });
                  if (next !== props.session) {
                    props.onCommit(next);
                  }
                }}
              />
            ))}
          </ActionPanel.Submenu>
        }
      />
      {mode.format === "plain" ? null : (
        <SettingRow
          id="variable"
          title="Variable Name"
          subtitle={mode.variableName}
          icon={Icon.Pencil}
          detail={props.detail}
          controls={props.controls}
          actions={
            <Action
              title="Set Variable Name"
              icon={Icon.Pencil}
              onAction={() =>
                props.onPush(
                  <VariableForm
                    initialValue={mode.variableName}
                    onSubmit={(variableName) => {
                      const next = applyFormat(props.session, { variableName });
                      if (next !== props.session) {
                        props.onCommit(next);
                      }
                    }}
                  />,
                )
              }
            />
          }
        />
      )}
    </>
  );
}

function ToggleRow(props: {
  id: string;
  title: string;
  enabled: boolean;
  detail: ReactElement;
  controls: CommandControls;
  onToggle: () => void;
}): ReactElement {
  return (
    <List.Item
      id={props.id}
      title={props.title}
      icon={props.enabled ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Circle}
      accessories={[{ text: props.enabled ? "On" : "Off" }]}
      detail={props.detail}
      actions={
        <ActionPanel>
          <Action
            title={props.enabled ? `Disable ${props.title}` : `Enable ${props.title}`}
            icon={Icon.Switch}
            onAction={props.onToggle}
          />
          <SharedActions controls={props.controls} index={props.controls.secretIndex} />
        </ActionPanel>
      }
    />
  );
}

function SettingRow(props: {
  id: string;
  title: string;
  subtitle: string;
  icon: Image.ImageLike;
  detail: ReactElement;
  actions: ReactNode;
  controls: CommandControls;
}): ReactElement {
  return (
    <List.Item
      id={props.id}
      title={props.title}
      subtitle={props.subtitle}
      icon={props.icon}
      detail={props.detail}
      actions={
        <ActionPanel>
          {props.actions}
          <SharedActions controls={props.controls} index={props.controls.secretIndex} />
        </ActionPanel>
      }
    />
  );
}

type CommandControls = {
  gate: ActionGate;
  visible: boolean;
  session: DeveloperSession;
  secretIndex: number;
  decreased: boolean;
  increased: boolean;
  onCopy: (index: number, close: boolean) => void;
  onCopyAll: () => void;
  onPaste: (index: number) => void;
  onRegenerate: (index: number | "all") => void;
  onCopyAndRegenerate: (index: number) => void;
  onToggleVisibility: () => void;
  onSaveVisibility: () => void;
  onDecrease: () => void;
  onIncrease: () => void;
  onReset: () => void;
};

function CopyAction(props: { controls: CommandControls; index: number }): ReactElement {
  return <Action title="Copy Secret" icon={Icon.Clipboard} onAction={() => props.controls.onCopy(props.index, true)} />;
}

function SharedActions(props: { controls: CommandControls; includeCopy?: boolean; index: number }): ReactElement {
  const controls = props.controls;
  const batch =
    controls.session.settings.kind === "token"
      ? controls.session.settings.tokenMode.batchSize
      : controls.session.settings.kind === "uuid"
        ? controls.session.settings.uuidMode.batchSize
        : controls.session.settings.kind === "aes"
          ? controls.session.settings.aesMode.batchSize
          : controls.session.settings.applicationMode.batchSize;
  return (
    <>
      {props.includeCopy === false ? null : <CopyAction controls={controls} index={props.index} />}
      <Action
        title="Paste Secret"
        icon={Icon.TextCursor}
        shortcut={PASTE_SHORTCUT}
        onAction={() => controls.onPaste(props.index)}
      />
      <Action
        title="Regenerate Secret"
        icon={Icon.RotateClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={() => controls.onRegenerate(props.index)}
      />
      <Action
        title="Copy and Regenerate"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Copy}
        onAction={() => controls.onCopyAndRegenerate(props.index)}
      />
      {batch > 1 ? <Action title="Copy All Secrets" icon={Icon.CopyClipboard} onAction={controls.onCopyAll} /> : null}
      {batch > 1 ? (
        <Action
          title="Regenerate All Secrets"
          icon={Icon.RotateClockwise}
          onAction={() => controls.onRegenerate("all")}
        />
      ) : null}
      <Action
        title={controls.visible ? "Hide Secret" : "Show Secret"}
        icon={controls.visible ? Icon.EyeDisabled : Icon.Eye}
        shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
        onAction={controls.onToggleVisibility}
      />
      <Action title="Save Visibility Default" icon={Icon.Gear} onAction={controls.onSaveVisibility} />
      {controls.decreased ? (
        <Action
          title="Decrease Size"
          icon={Icon.Minus}
          shortcut={{ modifiers: ["opt"], key: "arrowDown" }}
          onAction={controls.onDecrease}
        />
      ) : null}
      {controls.increased ? (
        <Action
          title="Increase Size"
          icon={Icon.Plus}
          shortcut={{ modifiers: ["opt"], key: "arrowUp" }}
          onAction={controls.onIncrease}
        />
      ) : null}
      <Action
        title="Reset Developer Settings"
        icon={Icon.ArrowCounterClockwise}
        shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
        style={Action.Style.Destructive}
        onAction={controls.onReset}
      />
    </>
  );
}

function ChoiceAction(props: {
  title: string;
  icon?: Image.ImageLike;
  selected: boolean;
  onSelect: () => void;
}): ReactElement {
  return (
    <Action
      title={props.title}
      icon={props.selected ? Icon.Checkmark : (props.icon ?? Icon.Circle)}
      onAction={props.onSelect}
    />
  );
}

function NumberForm(props: {
  navigationTitle: string;
  fieldTitle: string;
  actionTitle: string;
  minimum: number;
  maximum: number;
  initialValue: number;
  onSubmit: (value: number) => void;
}): ReactElement {
  const { pop } = useNavigation();
  const [value, setValue] = useState(String(props.initialValue));
  const parsed = /^[0-9]+$/u.test(value.trim()) ? Number(value.trim()) : Number.NaN;
  const error =
    Number.isInteger(parsed) && parsed >= props.minimum && parsed <= props.maximum
      ? undefined
      : `Enter a whole number from ${props.minimum} to ${props.maximum}.`;
  return (
    <Form
      enableDrafts={false}
      navigationTitle={props.navigationTitle}
      actions={
        <ActionPanel>
          <Action
            title={props.actionTitle}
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
        id="number"
        title={props.fieldTitle}
        value={value}
        error={error}
        placeholder={String(props.initialValue)}
        info={`Whole number from ${props.minimum} to ${props.maximum}.`}
        autoFocus
        onChange={setValue}
      />
    </Form>
  );
}

function VariableForm(props: { initialValue: string; onSubmit: (value: string) => void }): ReactElement {
  const { pop } = useNavigation();
  const [value, setValue] = useState(props.initialValue);
  const error = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/u.test(value)
    ? undefined
    : "Enter a variable name that starts with a letter or underscore.";
  return (
    <Form
      enableDrafts={false}
      navigationTitle="Variable Name"
      actions={
        <ActionPanel>
          <Action
            title="Set Variable Name"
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
        id="variableName"
        title="Variable Name"
        placeholder="APP_SECRET"
        value={value}
        error={error}
        info="Letters, digits, and underscores. This name is saved. The secret is not."
        autoFocus
        onChange={setValue}
      />
    </Form>
  );
}

function applySize(session: DeveloperSession, settings: DeveloperSettings): DeveloperSession {
  if (settings.kind === "token") {
    return settings.tokenMode.size === "custom"
      ? updateTokenCustomBytes(session, settings.tokenMode.customBytes)
      : updateTokenSize(session, settings.tokenMode.size);
  }
  if (settings.kind === "aes") {
    return updateAesBits(session, settings.aesMode.bits);
  }
  if (settings.kind === "application") {
    return updateApplicationBytes(session, settings.applicationMode.bytes);
  }
  return session;
}

function applyFormat(
  session: DeveloperSession,
  patch: { format?: SecretFormat; variableName?: string },
): DeveloperSession {
  if (session.settings.kind === "uuid") {
    return updateUuidPresentation(session, patch);
  }
  if (session.settings.kind === "aes") {
    return updateAesPresentation(session, patch);
  }
  if (session.settings.kind === "application") {
    return updateApplicationPresentation(session, patch);
  }
  return updateTokenPresentation(session, patch);
}

function activeMode(settings: DeveloperSettings): { format: SecretFormat; variableName: string } {
  if (settings.kind === "uuid") {
    return settings.uuidMode;
  }
  if (settings.kind === "aes") {
    return settings.aesMode;
  }
  if (settings.kind === "application") {
    return settings.applicationMode;
  }
  return settings.tokenMode;
}

function kindIcon(kind: DeveloperKind): Image.ImageLike {
  if (kind === "uuid") {
    return Icon.Fingerprint;
  }
  if (kind === "aes") {
    return Icon.Lock;
  }
  if (kind === "application") {
    return Icon.AppWindow;
  }
  return Icon.Key;
}

function encodingTitle(encoding: ByteEncoding): string {
  if (encoding === "hex") {
    return "Hex";
  }
  if (encoding === "base64url") {
    return "Base64URL";
  }
  return "Base64";
}

function formatTitle(format: SecretFormat): string {
  if (format === "json") {
    return "JSON";
  }
  if (format === "yaml") {
    return "YAML";
  }
  if (format === "env") {
    return "Environment variable";
  }
  if (format === "shell") {
    return "Shell assignment";
  }
  return "Plain text";
}

function presetTitle(preset: ApplicationPreset): string {
  if (preset === "api") {
    return "API token";
  }
  if (preset === "hmac-sha256") {
    return "JWT HMAC SHA-256";
  }
  if (preset === "hmac-sha384") {
    return "JWT HMAC SHA-384";
  }
  if (preset === "hmac-sha512") {
    return "JWT HMAC SHA-512";
  }
  if (preset === "session") {
    return "Session secret";
  }
  if (preset === "webhook") {
    return "Webhook signing secret";
  }
  if (preset === "env") {
    return "Environment secret";
  }
  if (preset === "csrf") {
    return "CSRF token";
  }
  if (preset === "custom") {
    return "Custom secret";
  }
  return "General secret";
}
