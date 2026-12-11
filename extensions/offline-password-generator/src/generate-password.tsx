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
  type LaunchProps,
} from "@raycast/api";
import { useEffect, useRef, useState, type ReactElement, type RefObject } from "react";
import { AdvancedSettings } from "./advanced-settings";
import { ApplyProfile } from "./apply-profile";
import { SaveProfileForm } from "./save-profile-form";
import { createActionGate, type ActionGate } from "./lib/actions";
import { concealedCopyOptions } from "./lib/clipboard";
import { createDefaultConfig, stepSize, toDraft } from "./lib/defaults";
import { failureMessage } from "./lib/errors";
import { launchExtensionCommand } from "./launch-extension-command";
import { showSafeFailure } from "./show-safe-failure";
import {
  selectionAfterModeChange,
  selectPasswordType,
  showsAdvancedSettings,
  visibleSettingIds,
} from "./lib/mode-controls";
import { memorableSeparatorError } from "./lib/memorable";
import { assertNever, isPasswordType } from "./lib/modes";
import { PATTERN_PRESETS, PATTERN_REFERENCE, patternPresetTitle } from "./lib/pattern";
import { PIN_ZERO_ENTROPY } from "./lib/pin";
import {
  createRecoveryBatch,
  RECOVERY_BATCH_GUIDANCE,
  RECOVERY_GUIDANCE,
  regenerateRecoveryCodes,
  type RecoveryBatch,
} from "./lib/recovery";
import { toggleRandomCategory } from "./lib/policy";
import { applyProfile, builtinProfiles, findMatchingProfile, type PasswordProfile } from "./lib/profiles";
import { profileMutationsAllowed, profileStoreMessage, type ProfileLoadResult } from "./lib/profile-store";
import { createPasswordResult } from "./lib/password-result";
import { readApplyProfileId } from "./lib/launch-context";
import { createRaycastConfigStore, createRaycastProfileStore, createRaycastVisibilityStore } from "./lib/storage";
import {
  createDefaultVisibility,
  sessionVisibility,
  visibilityMessage,
  type VisibilityPreferences,
} from "./lib/visibility";
import { type DocumentRevision } from "./lib/versioned-document";
import {
  MAX_LENGTH,
  MAX_PIN_LENGTH,
  MAX_RECOVERY_COUNT,
  MAX_RECOVERY_GROUP_LENGTH,
  MAX_RECOVERY_GROUPS,
  MAX_WORD_COUNT,
  MAX_WORD_LENGTH,
  MIN_LENGTH,
  MIN_PIN_LENGTH,
  MIN_RECOVERY_COUNT,
  MIN_RECOVERY_GROUP_LENGTH,
  MIN_RECOVERY_GROUPS,
  MIN_WORD_COUNT,
  MIN_WORD_LENGTH,
  RANDOM_LENGTH_PRESETS,
  type FieldError,
  type GeneratorMode,
  type MemorableSeparator,
  type PasswordConfig,
  type PasswordDraft,
  type PasswordResult,
} from "./lib/types";
import { fieldError, interactiveRecovery, validateConfig, validateDraft } from "./lib/validate";
import { PasswordDetail } from "./password-detail";

const SEPARATORS: ReadonlyArray<{ value: string; title: string }> = [
  { value: ".", title: "Period (.)" },
  { value: "_", title: "Underscore (_)" },
  { value: " ", title: "Space ( )" },
  { value: ",", title: "Comma (,)" },
  { value: ":", title: "Colon (:)" },
  { value: "/", title: "Slash (/)" },
  { value: "+", title: "Plus (+)" },
  { value: "*", title: "Asterisk (*)" },
  { value: "|", title: "Pipe (|)" },
  { value: "", title: "None" },
  { value: "digit", title: "Random Digit (0–9)" },
];
const WORD_COUNTS = [3, 4, 5, 6, 7, 8] as const;
const PIN_LENGTHS = [4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

const PASTE_SHORTCUT: Keyboard.Shortcut = { modifiers: ["cmd", "shift"], key: "return" };

function createPassword(config: PasswordConfig): PasswordResult | null {
  try {
    return createPasswordResult(config);
  } catch {
    return null;
  }
}

function separatorIcon(separator: string): Image.ImageLike {
  switch (separator) {
    case ".":
      return Icon.Dot;
    case "_":
    case "|":
      return Icon.Minus;
    case " ":
      return Icon.Circle;
    case "/":
      return Icon.ArrowRight;
    case "+":
      return Icon.Plus;
    case "*":
      return Icon.Star;
    case "":
      return Icon.XMarkCircle;
    case "digit":
      return Icon.Hashtag;
    default:
      return Icon.Pencil;
  }
}

function separatorSymbol(separator: string): string {
  if (separator === "digit") {
    return "0–9";
  }
  if (separator === "") {
    return "None";
  }
  if (separator === " ") {
    return "Space";
  }
  return separator;
}

function separatorTitle(separator: string): string {
  return SEPARATORS.find((item) => item.value === separator)?.title ?? `Custom ${JSON.stringify(separator)}`;
}

function randomLengthOptions(length: number): number[] {
  const values = new Set<number>(RANDOM_LENGTH_PRESETS);
  if (length >= 4 && length <= 128) {
    values.add(length);
  }
  return [...values].sort((left, right) => left - right);
}

async function showFailure(kind: Parameters<typeof failureMessage>[0]): Promise<void> {
  await showSafeFailure(failureMessage(kind));
}

type CommandControls = {
  gate: ActionGate;
  passwordRef: RefObject<string | null>;
  configRef: RefObject<PasswordConfig | null>;
  visible: boolean;
  decreased: PasswordConfig | null;
  increased: PasswordConfig | null;
  flushCurrent: (token: number, password: string) => Promise<boolean>;
  onRegenerated: (result: PasswordResult) => void;
  onClear: () => void;
  onToggleVisibility: () => void;
  onSaveVisibility: () => void;
  onApply: (config: PasswordConfig) => void;
  onReset: () => void;
  onAdvanced: (() => void) | null;
};

export default function Command(props: LaunchProps) {
  const { push } = useNavigation();
  const store = useRef(createRaycastConfigStore());
  const lastValidRef = useRef<PasswordConfig>(createDefaultConfig());
  const profileStore = useRef(createRaycastProfileStore());
  const gate = useRef(createActionGate());
  const passwordRef = useRef<string | null>(null);
  const configRef = useRef<PasswordConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const visibilityStore = useRef(createRaycastVisibilityStore());
  const [visibility, setVisibility] = useState<VisibilityPreferences>(createDefaultVisibility());
  const [visibilityRevision, setVisibilityRevision] = useState<DocumentRevision>({ tag: "missing" });
  const [visibilityWritable, setVisibilityWritable] = useState(true);
  const [sessionByMode, setSessionByMode] = useState<Partial<Record<GeneratorMode, boolean>>>({});
  const [selectedId, setSelectedId] = useState("password");
  const [draft, setDraft] = useState<PasswordDraft>(() => toDraft(createDefaultConfig()));
  const visible = sessionVisibility(visibility[draft.type], sessionByMode[draft.type] ?? null);
  const allowSaveRef = useRef(true);
  const storageKindRef = useRef<"ok" | "corrupt" | "unsupported">("ok");
  const [result, setResult] = useState<PasswordResult | null>(null);
  const [recoveryBatch, setRecoveryBatch] = useState<RecoveryBatch | null>(null);
  const [selectedCodeId, setSelectedCodeId] = useState<string | null>(null);
  const [profileLoad, setProfileLoad] = useState<ProfileLoadResult>({
    status: "missing",
    revision: { tag: "missing" },
    profiles: [],
  });

  const validation = validateDraft(draft, lastValidRef.current);
  if (validation.ok) {
    lastValidRef.current = validation.config;
  }
  const activeConfig = validation.ok ? validation.config : null;
  const password = result?.password ?? null;
  passwordRef.current = password;
  configRef.current = activeConfig;
  const errors = validation.ok ? [] : validation.errors;
  const decreased = activeConfig === null ? null : stepSize(activeConfig, -1);
  const increased = activeConfig === null ? null : stepSize(activeConfig, 1);

  const controls: CommandControls = {
    gate: gate.current,
    passwordRef,
    configRef,
    visible,
    decreased,
    increased,
    flushCurrent,
    onRegenerated: setResult,
    onClear: () => setResult(null),
    onToggleVisibility: () => setSessionByMode((current) => ({ ...current, [draft.type]: !visible })),
    onSaveVisibility: () => {
      void (async () => {
        if (!visibilityWritable) {
          await showSafeFailure(visibilityMessage("read-only"));
          return;
        }
        const next = { ...visibility, [draft.type]: visible };
        const saved = await visibilityStore.current.save(visibilityRevision, next);
        if (!saved.ok) {
          await showSafeFailure(visibilityMessage(saved.reason));
          return;
        }
        setVisibility(saved.preferences);
        setVisibilityRevision(saved.revision);
        setSessionByMode((current) => ({ ...current, [draft.type]: undefined }));
        await showToast({ style: Toast.Style.Success, title: "Visibility default saved" });
      })();
    },
    onApply: (config) => commitDraft(toDraft(config)),
    onReset: () => {
      void reset();
    },
    onAdvanced: draft.type === "random" ? () => push(<AdvancedSettings draft={draft} onChange={commitDraft} />) : null,
  };

  useEffect(() => {
    let active = true;
    void profileStore.current.load().then((loaded) => {
      if (active) {
        setProfileLoad(loaded);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const recovery = interactiveRecovery(await store.current.load());
        const visibilityLoad = await visibilityStore.current.load();
        if (!active) {
          return;
        }
        if (visibilityLoad.status === "valid" || visibilityLoad.status === "missing") {
          setVisibility(visibilityLoad.preferences);
          setVisibilityRevision(visibilityLoad.revision);
          setVisibilityWritable(true);
        } else {
          setVisibilityWritable(false);
        }
        let nextConfig = recovery.config;
        const requested = readApplyProfileId(props.launchContext);
        if (requested) {
          const loadedProfiles = await profileStore.current.load();
          const available = [
            ...builtinProfiles(),
            ...(loadedProfiles.status === "valid" ? loadedProfiles.profiles : []),
          ];
          const profile = available.find((item) => item.id === requested);
          if (profile) {
            try {
              nextConfig = applyProfile(recovery.config, profile);
            } catch {
              nextConfig = recovery.config;
            }
          }
        }
        allowSaveRef.current = recovery.allowSave;
        storageKindRef.current =
          recovery.warning && !recovery.allowSave
            ? recovery.warning.includes("unsupported")
              ? "unsupported"
              : "corrupt"
            : "ok";
        if (!active) {
          return;
        }
        if (recovery.warning) {
          await showSafeFailure(recovery.warning);
        }
        publish(nextConfig, nextConfig !== recovery.config);
      } catch {
        if (active) {
          setResult(null);
          await showFailure("load");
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

    function publish(config: PasswordConfig, persist: boolean): void {
      lastValidRef.current = config;
      setDraft(toDraft(config));
      rememberGeneration(config);
      if (persist && allowSaveRef.current) {
        store.current.schedule(config);
      }
    }
  }, []);

  function rememberGeneration(config: PasswordConfig): void {
    if (config.type === "recovery") {
      setResult(null);
      try {
        const batch = createRecoveryBatch(config.recovery);
        setRecoveryBatch(batch);
        setSelectedCodeId(batch.codes[0]?.id ?? null);
      } catch {
        setRecoveryBatch(null);
        setSelectedCodeId(null);
        void showFailure("generate");
      }
      return;
    }
    setRecoveryBatch(null);
    setSelectedCodeId(null);
    const generated = createPassword(config);
    if (!generated) {
      setResult(null);
      void showFailure("generate");
      return;
    }
    setResult(generated);
  }

  function commitDraft(nextDraft: PasswordDraft): void {
    gate.current.invalidate();
    setDraft(nextDraft);
    const nextValidation = validateDraft(nextDraft, lastValidRef.current);
    if (!nextValidation.ok) {
      store.current.cancelPending();
      setResult(null);
      setRecoveryBatch(null);
      setSelectedCodeId(null);
      return;
    }
    lastValidRef.current = nextValidation.config;
    rememberGeneration(nextValidation.config);
    if (allowSaveRef.current) {
      store.current.schedule(nextValidation.config);
    }
  }

  async function flushCurrent(token: number, currentPassword: string): Promise<boolean> {
    try {
      await store.current.flush();
    } catch {
      await showFailure("save");
      return false;
    }
    return gate.current.isCurrent(token) && passwordRef.current === currentPassword;
  }

  async function reset(): Promise<void> {
    if (storageKindRef.current === "unsupported") {
      await showSafeFailure("Saved settings use an unsupported version and were left unchanged.");
      return;
    }
    const confirmed = await confirmAlert({
      title: "Reset to Defaults",
      message: "This replaces the saved generator settings after you confirm.",
      primaryAction: { title: "Reset to Defaults", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) {
      return;
    }
    gate.current.invalidate();
    void gate.current.run(async (token) => {
      try {
        await store.current.reset();
      } catch {
        await showFailure("save");
        return;
      }
      allowSaveRef.current = true;
      storageKindRef.current = "ok";
      try {
        await store.current.reset();
      } catch {
        await showFailure("save");
        return;
      }
      if (!gate.current.isCurrent(token)) {
        return;
      }
      const defaults = createDefaultConfig();
      lastValidRef.current = defaults;
      setSessionByMode({});
      setDraft(toDraft(defaults));
      setResult(createPassword(defaults));
    });
  }

  function detail(): ReactElement {
    return (
      <PasswordDetail
        password={draft.type === "recovery" ? null : password}
        visible={visible}
        result={draft.type === "recovery" ? null : result}
        note={
          draft.type === "pattern"
            ? PATTERN_REFERENCE
            : result?.type === "pin" && result.entropyBits === 0
              ? PIN_ZERO_ENTROPY
              : null
        }
        separator={
          draft.type === "memorable"
            ? { icon: separatorIcon(draft.memorable.separator), text: separatorSymbol(draft.memorable.separator) }
            : null
        }
      />
    );
  }

  const savedProfiles = profileLoad.status === "valid" ? profileLoad.profiles : [];
  const knownProfiles = [...builtinProfiles(), ...savedProfiles];
  const matchedProfile = activeConfig ? findMatchingProfile(activeConfig, knownProfiles) : null;

  function applySelected(profile: PasswordProfile): void {
    const base = activeConfig ?? createDefaultConfig();
    commitDraft(toDraft(applyProfile(base, profile)));
  }

  function chooseType(type: GeneratorMode): void {
    const next = selectPasswordType(draft, type);
    if (next === draft) {
      return;
    }
    commitDraft(next);
    setSelectedId((current) => selectionAfterModeChange(current, type));
  }

  function replaceRecoveryCodes(ids: readonly string[]): void {
    if (!activeConfig || activeConfig.type !== "recovery" || !recoveryBatch) {
      return;
    }
    const next = regenerateRecoveryCodes(recoveryBatch, activeConfig.recovery, ids);
    if (!next) {
      setRecoveryBatch(null);
      void showFailure("generate");
      return;
    }
    setRecoveryBatch(next);
  }

  async function copyText(value: string, title: string): Promise<void> {
    try {
      await Clipboard.copy(value, concealedCopyOptions());
      await showHUD(title);
    } catch {
      await showFailure("copy");
    }
  }

  function recoveryDetail(): ReactElement {
    const shown =
      visible && recoveryBatch
        ? recoveryBatch.codes.map((entry, index) => `${index + 1}. ${entry.code}`).join("\n\n")
        : "Recovery codes are hidden.";
    return (
      <List.Item.Detail
        markdown={shown}
        metadata={
          <List.Item.Detail.Metadata>
            <List.Item.Detail.Metadata.Label
              title="One code"
              text={
                recoveryBatch
                  ? `${recoveryBatch.perCodeEntropyBits.toFixed(1)} bits if generated on its own`
                  : "Not available"
              }
            />
            <List.Item.Detail.Metadata.Label
              title={recoveryBatch?.unique ? "Ordered unique batch" : "Independent codes"}
              text={
                recoveryBatch
                  ? `${recoveryBatch.batchEntropyBits.toFixed(1)} bits of sampling randomness. This is not the security of an account that accepts any one code.`
                  : "Not available"
              }
            />
            <List.Item.Detail.Metadata.Label title="Use" text={RECOVERY_GUIDANCE} />
            <List.Item.Detail.Metadata.Label title="Account guessing" text={RECOVERY_BATCH_GUIDANCE} />
          </List.Item.Detail.Metadata>
        }
      />
    );
  }

  function chooseLength(length: number): void {
    commitDraft({ ...draft, random: { ...draft.random, length: String(length) } });
  }

  function chooseWordCount(wordCount: number): void {
    commitDraft({ ...draft, memorable: { ...draft.memorable, wordCount: String(wordCount) } });
  }

  function choosePinLength(length: number): void {
    commitDraft({ ...draft, pin: { ...draft.pin, length: String(length) } });
  }

  function chooseSeparator(separator: MemorableSeparator): void {
    commitDraft({ ...draft, memorable: { ...draft.memorable, separator } });
  }

  function toggleRandom(key: "uppercase" | "lowercase" | "numbers" | "symbols"): void {
    commitDraft(toggleRandomCategory(draft, key));
  }

  const currentLength = activeConfig?.random.length ?? Number(draft.random.length);
  const currentWords = activeConfig?.memorable.wordCount ?? Number(draft.memorable.wordCount);
  const currentDigits = activeConfig?.pin.length ?? Number(draft.pin.length);

  return (
    <List
      isLoading={loading}
      isShowingDetail
      filtering
      searchBarPlaceholder="Search settings"
      selectedItemId={
        recoveryBatch?.codes.some((code) => code.id === selectedId)
          ? selectedId
          : selectionAfterModeChange(selectedId, draft.type)
      }
      onSelectionChange={(id) => {
        if (!id) {
          return;
        }
        if (recoveryBatch?.codes.some((code) => code.id === id)) {
          setSelectedId(id);
          setSelectedCodeId(id);
          return;
        }
        if (visibleSettingIds(draft.type).includes(id)) {
          setSelectedId(id);
        }
      }}
    >
      {visibleSettingIds(draft.type).includes("password") ? (
        <List.Section title="Password">
          <List.Item
            id="password"
            title="Password"
            subtitle={result ? result.strength : "Not available"}
            icon={Icon.Key}
            detail={detail()}
            actions={
              <ActionPanel>
                <CopyAction controls={controls} />
                <CopyAction controls={controls} />
                <SharedActions controls={controls} includeCopy={false} />
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}
      {draft.type === "recovery" && recoveryBatch ? (
        <List.Section title="Recovery Codes">
          {recoveryBatch.codes.map((entry, index) => (
            <List.Item
              key={entry.id}
              id={entry.id}
              title={`Recovery Code ${index + 1}`}
              subtitle={visible ? entry.code : "Hidden"}
              icon={entry.id === selectedCodeId ? Icon.CheckCircle : Icon.Circle}
              keywords={["recovery", "code", String(index + 1)]}
              detail={recoveryDetail()}
              actions={
                <ActionPanel>
                  <Action
                    title={entry.id === selectedCodeId ? "Selected Recovery Code" : "Select Recovery Code"}
                    icon={Icon.CheckCircle}
                    onAction={() => setSelectedCodeId(entry.id)}
                  />
                  <Action
                    title="Copy Recovery Code"
                    icon={Icon.Clipboard}
                    onAction={() => void copyText(entry.code, "Recovery code copied")}
                  />
                  <Action
                    title="Copy All Recovery Codes"
                    icon={Icon.CopyClipboard}
                    onAction={() =>
                      void copyText(recoveryBatch.codes.map((code) => code.code).join("\n"), "Recovery codes copied")
                    }
                  />
                  <Action
                    title="Regenerate Selected Code"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={() => replaceRecoveryCodes([entry.id])}
                  />
                  <Action
                    title="Regenerate All Recovery Codes"
                    icon={Icon.Repeat}
                    onAction={() => replaceRecoveryCodes(recoveryBatch.codes.map((code) => code.id))}
                  />
                  <SharedActions controls={controls} includeCopy={false} includePasswordActions={false} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : null}
      <List.Section title="Settings">
        <List.Item
          id="type"
          title="Type"
          subtitle={typeTitle(draft.type)}
          icon={typeIcon(draft.type)}
          detail={detail()}
          actions={
            <ActionPanel>
              <ActionPanel.Submenu title="Type" icon={typeIcon(draft.type)}>
                <ChoiceAction
                  title="Random"
                  icon={Icon.Shuffle}
                  selected={draft.type === "random"}
                  onSelect={() => chooseType("random")}
                />
                <ChoiceAction
                  title="Memorable"
                  icon={Icon.QuotationMarks}
                  selected={draft.type === "memorable"}
                  onSelect={() => chooseType("memorable")}
                />
                <ChoiceAction
                  title="PIN"
                  icon={Icon.Hashtag}
                  selected={draft.type === "pin"}
                  onSelect={() => chooseType("pin")}
                />
                <ChoiceAction
                  title="Pattern"
                  icon={Icon.Text}
                  selected={draft.type === "pattern"}
                  onSelect={() => chooseType("pattern")}
                />
                <ChoiceAction
                  title="Recovery Codes"
                  icon={Icon.Key}
                  selected={draft.type === "recovery"}
                  onSelect={() => chooseType("recovery")}
                />
              </ActionPanel.Submenu>
              <SharedActions controls={controls} />
            </ActionPanel>
          }
        />
        {visibleSettingIds(draft.type).includes("profile") ? (
          <List.Item
            id="profile"
            title="Profile"
            subtitle={matchedProfile?.name ?? "Custom"}
            icon={Icon.Layers}
            detail={detail()}
            actions={
              <ActionPanel>
                <Action
                  title="Apply Profile"
                  icon={Icon.Layers}
                  onAction={() =>
                    push(
                      <ApplyProfile
                        builtins={builtinProfiles()}
                        saved={savedProfiles}
                        load={profileLoad}
                        onApply={applySelected}
                      />,
                    )
                  }
                />
                <Action
                  title="Save as Profile"
                  icon={Icon.Plus}
                  onAction={() => {
                    if (!activeConfig) {
                      void showFailure("save");
                      return;
                    }
                    if (!profileMutationsAllowed(profileLoad)) {
                      void showSafeFailure(
                        profileStoreMessage(profileLoad.status === "unsupported-version" ? "read-only" : "corrupt"),
                      );
                      return;
                    }
                    push(
                      <SaveProfileForm
                        config={activeConfig}
                        profiles={savedProfiles}
                        revision={profileLoad.revision}
                        store={profileStore.current}
                        onSaved={setProfileLoad}
                      />,
                    );
                  }}
                />
                <SharedActions controls={controls} />
              </ActionPanel>
            }
          />
        ) : null}
        {visibleSettingIds(draft.type).includes("size") ? (
          <List.Item
            id="size"
            title={draft.type === "memorable" ? "Word Count" : draft.type === "pin" ? "PIN Length" : "Length"}
            subtitle={sizeSubtitle(draft, activeConfig)}
            icon={Icon.Ruler}
            detail={detail()}
            accessories={sizeError(errors, draft)}
            actions={
              <ActionPanel>
                {draft.type === "random" ? (
                  <ActionPanel.Submenu title="Length" icon={Icon.Ruler}>
                    {randomLengthOptions(currentLength).map((length) => (
                      <ChoiceAction
                        key={length}
                        title={`${length} Characters`}
                        selected={length === currentLength}
                        onSelect={() => chooseLength(length)}
                      />
                    ))}
                    <Action
                      title="Custom Length"
                      icon={Icon.Pencil}
                      onAction={() =>
                        push(
                          <CustomNumberForm
                            navigationTitle="Custom Length"
                            fieldTitle="Length"
                            actionTitle="Set Length"
                            placeholder="20"
                            minimum={MIN_LENGTH}
                            maximum={MAX_LENGTH}
                            initialValue={currentLength}
                            onSubmit={chooseLength}
                          />,
                        )
                      }
                    />
                  </ActionPanel.Submenu>
                ) : null}
                {draft.type === "memorable" ? (
                  <ActionPanel.Submenu title="Word Count" icon={Icon.Ruler}>
                    {WORD_COUNTS.map((count) => (
                      <ChoiceAction
                        key={count}
                        title={`${count} Words`}
                        selected={count === currentWords}
                        onSelect={() => chooseWordCount(count)}
                      />
                    ))}
                    <Action
                      title="Custom Word Count"
                      icon={Icon.Pencil}
                      onAction={() =>
                        push(
                          <CustomNumberForm
                            navigationTitle="Custom Word Count"
                            fieldTitle="Words"
                            actionTitle="Set Word Count"
                            placeholder="6"
                            minimum={MIN_WORD_COUNT}
                            maximum={MAX_WORD_COUNT}
                            initialValue={currentWords}
                            onSubmit={chooseWordCount}
                          />,
                        )
                      }
                    />
                  </ActionPanel.Submenu>
                ) : null}
                {draft.type === "pin" ? (
                  <ActionPanel.Submenu title="Digit Count" icon={Icon.Ruler}>
                    {PIN_LENGTHS.map((length) => (
                      <ChoiceAction
                        key={length}
                        title={`${length} Digits`}
                        selected={length === currentDigits}
                        onSelect={() => choosePinLength(length)}
                      />
                    ))}
                    <Action
                      title="Custom Digit Count"
                      icon={Icon.Pencil}
                      onAction={() =>
                        push(
                          <CustomNumberForm
                            navigationTitle="Custom Digit Count"
                            fieldTitle="Digits"
                            actionTitle="Set Digit Count"
                            placeholder="6"
                            minimum={MIN_PIN_LENGTH}
                            maximum={MAX_PIN_LENGTH}
                            initialValue={currentDigits}
                            onSubmit={choosePinLength}
                          />,
                        )
                      }
                    />
                  </ActionPanel.Submenu>
                ) : null}
                <SharedActions controls={controls} />
              </ActionPanel>
            }
          />
        ) : null}
        {draft.type === "random" ? (
          <>
            <ToggleRow
              id="uppercase"
              title="Uppercase"
              enabled={draft.random.uppercase}
              detail={detail()}
              controls={controls}
              onToggle={() => toggleRandom("uppercase")}
            />
            <ToggleRow
              id="lowercase"
              title="Lowercase"
              enabled={draft.random.lowercase}
              detail={detail()}
              controls={controls}
              onToggle={() => toggleRandom("lowercase")}
            />
            <ToggleRow
              id="numbers"
              title="Numbers"
              enabled={draft.random.numbers}
              detail={detail()}
              controls={controls}
              onToggle={() => toggleRandom("numbers")}
            />
            <ToggleRow
              id="symbols"
              title="Symbols"
              enabled={draft.random.symbols}
              detail={detail()}
              controls={controls}
              onToggle={() => toggleRandom("symbols")}
              error={fieldError(errors, "categories")}
            />
          </>
        ) : null}
        {draft.type === "memorable" ? (
          <>
            <List.Item
              id="capitalize"
              title="Capitalization"
              subtitle={
                draft.memorable.capitalization === "upper"
                  ? "Uppercase"
                  : draft.memorable.capitalization === "first"
                    ? "First letter"
                    : "Lowercase"
              }
              icon={Icon.Text}
              detail={detail()}
              actions={
                <ActionPanel>
                  <ActionPanel.Submenu title="Capitalization" icon={Icon.Text}>
                    <ChoiceAction
                      title="Lowercase"
                      selected={draft.memorable.capitalization === "lower"}
                      onSelect={() =>
                        commitDraft({ ...draft, memorable: { ...draft.memorable, capitalization: "lower" } })
                      }
                    />
                    <ChoiceAction
                      title="First Letter"
                      selected={draft.memorable.capitalization === "first"}
                      onSelect={() =>
                        commitDraft({ ...draft, memorable: { ...draft.memorable, capitalization: "first" } })
                      }
                    />
                    <ChoiceAction
                      title="Uppercase"
                      selected={draft.memorable.capitalization === "upper"}
                      onSelect={() =>
                        commitDraft({ ...draft, memorable: { ...draft.memorable, capitalization: "upper" } })
                      }
                    />
                  </ActionPanel.Submenu>
                  <SharedActions controls={controls} />
                </ActionPanel>
              }
            />
            <ToggleRow
              id="full-words"
              title="Use Full Words"
              enabled={draft.memorable.useFullWords}
              detail={detail()}
              controls={controls}
              onToggle={() =>
                commitDraft({
                  ...draft,
                  memorable: { ...draft.memorable, useFullWords: !draft.memorable.useFullWords },
                })
              }
            />
            <List.Item
              id="word-length"
              title="Source Word Length"
              subtitle={`${draft.memorable.minWordLength}–${draft.memorable.maxWordLength} before shortening`}
              icon={Icon.Filter}
              detail={detail()}
              accessories={[
                ...(fieldError(errors, "wordLength") ? [{ text: fieldError(errors, "wordLength") ?? "" }] : []),
                ...(draft.memorable.useFullWords ? [] : [{ text: "Shortening can still produce 4-character tokens" }]),
              ]}
              actions={
                <ActionPanel>
                  <Action
                    title="Set Minimum Source Length"
                    icon={Icon.Pencil}
                    onAction={() =>
                      push(
                        <CustomNumberForm
                          navigationTitle="Minimum Source Word Length"
                          fieldTitle="Minimum"
                          actionTitle="Set Minimum"
                          placeholder="1"
                          minimum={MIN_WORD_LENGTH}
                          maximum={MAX_WORD_LENGTH}
                          initialValue={Number(draft.memorable.minWordLength)}
                          onSubmit={(value) =>
                            commitDraft({ ...draft, memorable: { ...draft.memorable, minWordLength: String(value) } })
                          }
                        />,
                      )
                    }
                  />
                  <Action
                    title="Set Maximum Source Length"
                    icon={Icon.Pencil}
                    onAction={() =>
                      push(
                        <CustomNumberForm
                          navigationTitle="Maximum Source Word Length"
                          fieldTitle="Maximum"
                          actionTitle="Set Maximum"
                          placeholder="32"
                          minimum={MIN_WORD_LENGTH}
                          maximum={MAX_WORD_LENGTH}
                          initialValue={Number(draft.memorable.maxWordLength)}
                          onSubmit={(value) =>
                            commitDraft({ ...draft, memorable: { ...draft.memorable, maxWordLength: String(value) } })
                          }
                        />,
                      )
                    }
                  />
                  <SharedActions controls={controls} />
                </ActionPanel>
              }
            />
            <List.Item
              id="separator"
              title="Separator"
              subtitle={separatorTitle(draft.memorable.separator)}
              icon={separatorIcon(draft.memorable.separator)}
              detail={detail()}
              actions={
                <ActionPanel>
                  <ActionPanel.Submenu title="Separator" icon={separatorIcon(draft.memorable.separator)}>
                    {SEPARATORS.map((separator) => (
                      <ChoiceAction
                        key={separator.title}
                        title={separator.title}
                        selected={separator.value === draft.memorable.separator}
                        onSelect={() => chooseSeparator(separator.value)}
                      />
                    ))}
                    <Action
                      title="Custom Separator"
                      icon={Icon.Pencil}
                      onAction={() =>
                        push(
                          <CustomSeparatorForm
                            initialValue={
                              SEPARATORS.some((item) => item.value === draft.memorable.separator)
                                ? "_"
                                : draft.memorable.separator
                            }
                            onSubmit={chooseSeparator}
                          />,
                        )
                      }
                    />
                  </ActionPanel.Submenu>
                  <SharedActions controls={controls} />
                </ActionPanel>
              }
            />
          </>
        ) : null}
        {draft.type === "pin" ? (
          <>
            <List.Item
              id="pin-pool"
              title="Digit Pool"
              subtitle={`Allowed ${draft.pin.allowedDigits || "none"}; excluded ${draft.pin.excludedDigits || "none"}`}
              icon={Icon.Hashtag}
              detail={detail()}
              accessories={errorAccessory(fieldError(errors, "allowedDigits") ?? fieldError(errors, "excludedDigits"))}
              actions={
                <ActionPanel>
                  <Action
                    title="Set Allowed Digits"
                    icon={Icon.Pencil}
                    onAction={() =>
                      push(
                        <CustomTextForm
                          navigationTitle="Allowed Digits"
                          fieldTitle="Digits"
                          actionTitle="Set Allowed Digits"
                          placeholder="0123456789"
                          initialValue={draft.pin.allowedDigits}
                          onSubmit={(value) => commitDraft({ ...draft, pin: { ...draft.pin, allowedDigits: value } })}
                        />,
                      )
                    }
                  />
                  <Action
                    title="Set Excluded Digits"
                    icon={Icon.XMarkCircle}
                    onAction={() =>
                      push(
                        <CustomTextForm
                          navigationTitle="Excluded Digits"
                          fieldTitle="Digits"
                          actionTitle="Set Excluded Digits"
                          placeholder="0"
                          initialValue={draft.pin.excludedDigits}
                          onSubmit={(value) => commitDraft({ ...draft, pin: { ...draft.pin, excludedDigits: value } })}
                        />,
                      )
                    }
                  />
                  <SharedActions controls={controls} />
                </ActionPanel>
              }
            />
            <ToggleRow
              id="pin-repeat"
              title="No Repeated Digits"
              enabled={draft.pin.noRepeat}
              detail={detail()}
              controls={controls}
              error={fieldError(errors, "noRepeat")}
              onToggle={() => commitDraft({ ...draft, pin: { ...draft.pin, noRepeat: !draft.pin.noRepeat } })}
            />
          </>
        ) : null}
        {draft.type === "pattern" ? (
          <>
            <List.Item
              id="template"
              title="Template"
              subtitle={draft.pattern.template || "Required"}
              icon={Icon.Text}
              detail={detail()}
              accessories={fieldError(errors, "template") ? [{ text: fieldError(errors, "template") }] : undefined}
              actions={
                <ActionPanel>
                  <Action
                    title="Edit Template"
                    icon={Icon.Pencil}
                    onAction={() =>
                      push(
                        <CustomTextForm
                          navigationTitle="Pattern Template"
                          fieldTitle="Template"
                          actionTitle="Set Template"
                          placeholder="AAAA-9999-aaaa"
                          info={PATTERN_REFERENCE}
                          initialValue={draft.pattern.template}
                          onSubmit={(value) =>
                            commitDraft({ ...draft, pattern: { ...draft.pattern, template: value } })
                          }
                        />,
                      )
                    }
                  />
                  <SharedActions controls={controls} includeCopy={false} />
                </ActionPanel>
              }
            />
            <List.Item
              id="preset"
              title="Preset"
              subtitle={patternPresetTitle(draft.pattern.template)}
              icon={Icon.List}
              detail={detail()}
              actions={
                <ActionPanel>
                  <ActionPanel.Submenu title="Pattern Preset" icon={Icon.List}>
                    {PATTERN_PRESETS.map((preset) => (
                      <ChoiceAction
                        key={preset.id}
                        title={preset.title}
                        selected={preset.template === draft.pattern.template}
                        onSelect={() =>
                          commitDraft({ ...draft, pattern: { ...draft.pattern, template: preset.template } })
                        }
                      />
                    ))}
                  </ActionPanel.Submenu>
                  <SharedActions controls={controls} includeCopy={false} />
                </ActionPanel>
              }
            />
            <ToggleRow
              id="pattern-ambiguous"
              title="Exclude Ambiguous Characters"
              enabled={draft.pattern.excludeAmbiguous}
              detail={detail()}
              controls={controls}
              onToggle={() =>
                commitDraft({
                  ...draft,
                  pattern: { ...draft.pattern, excludeAmbiguous: !draft.pattern.excludeAmbiguous },
                })
              }
            />
          </>
        ) : null}
        {draft.type === "recovery" ? (
          <>
            <List.Item
              id="recovery-count"
              title="Code Count"
              subtitle={draft.recovery.count}
              icon={Icon.Hashtag}
              detail={recoveryDetail()}
              accessories={errorAccessory(fieldError(errors, "recoveryCount"))}
              actions={
                <ActionPanel>
                  <Action
                    title="Set Code Count"
                    icon={Icon.Pencil}
                    onAction={() =>
                      push(
                        <CustomNumberForm
                          navigationTitle="Recovery Code Count"
                          fieldTitle="Codes"
                          actionTitle="Set Code Count"
                          placeholder="10"
                          minimum={MIN_RECOVERY_COUNT}
                          maximum={MAX_RECOVERY_COUNT}
                          initialValue={Number(draft.recovery.count)}
                          onSubmit={(value) =>
                            commitDraft({ ...draft, recovery: { ...draft.recovery, count: String(value) } })
                          }
                        />,
                      )
                    }
                  />
                  <SharedActions controls={controls} includeCopy={false} includePasswordActions={false} />
                </ActionPanel>
              }
            />
            <List.Item
              id="recovery-groups"
              title="Groups"
              subtitle={draft.recovery.groups}
              icon={Icon.AppWindowGrid3x3}
              detail={recoveryDetail()}
              accessories={errorAccessory(
                fieldError(errors, "recoveryGroups") ?? fieldError(errors, "recoveryGroupLength"),
              )}
              actions={
                <ActionPanel>
                  <Action
                    title="Set Groups"
                    icon={Icon.Pencil}
                    onAction={() =>
                      push(
                        <CustomNumberForm
                          navigationTitle="Recovery Groups"
                          fieldTitle="Groups"
                          actionTitle="Set Groups"
                          placeholder="3"
                          minimum={MIN_RECOVERY_GROUPS}
                          maximum={MAX_RECOVERY_GROUPS}
                          initialValue={Number(draft.recovery.groups)}
                          onSubmit={(value) =>
                            commitDraft({ ...draft, recovery: { ...draft.recovery, groups: String(value) } })
                          }
                        />,
                      )
                    }
                  />
                  <SharedActions controls={controls} includeCopy={false} includePasswordActions={false} />
                </ActionPanel>
              }
            />
            <List.Item
              id="recovery-length"
              title="Characters per Group"
              subtitle={draft.recovery.groupLength}
              icon={Icon.Ruler}
              detail={recoveryDetail()}
              accessories={errorAccessory(fieldError(errors, "recoveryGroupLength"))}
              actions={
                <ActionPanel>
                  <Action
                    title="Set Group Length"
                    icon={Icon.Pencil}
                    onAction={() =>
                      push(
                        <CustomNumberForm
                          navigationTitle="Characters per Group"
                          fieldTitle="Characters"
                          actionTitle="Set Group Length"
                          placeholder="4"
                          minimum={MIN_RECOVERY_GROUP_LENGTH}
                          maximum={MAX_RECOVERY_GROUP_LENGTH}
                          initialValue={Number(draft.recovery.groupLength)}
                          onSubmit={(value) =>
                            commitDraft({ ...draft, recovery: { ...draft.recovery, groupLength: String(value) } })
                          }
                        />,
                      )
                    }
                  />
                  <SharedActions controls={controls} includeCopy={false} includePasswordActions={false} />
                </ActionPanel>
              }
            />
            <List.Item
              id="recovery-case"
              title="Alphabet"
              subtitle={`${draft.recovery.uppercase ? "A" : ""}${draft.recovery.lowercase ? "a" : ""}${draft.recovery.digits ? "9" : ""}`}
              icon={Icon.Text}
              detail={recoveryDetail()}
              accessories={errorAccessory(fieldError(errors, "recoveryAlphabet"))}
              actions={
                <ActionPanel>
                  <Action
                    title={draft.recovery.uppercase ? "Remove Uppercase" : "Add Uppercase"}
                    icon={Icon.Text}
                    onAction={() =>
                      commitDraft({ ...draft, recovery: { ...draft.recovery, uppercase: !draft.recovery.uppercase } })
                    }
                  />
                  <Action
                    title={draft.recovery.lowercase ? "Remove Lowercase" : "Add Lowercase"}
                    icon={Icon.Text}
                    onAction={() =>
                      commitDraft({ ...draft, recovery: { ...draft.recovery, lowercase: !draft.recovery.lowercase } })
                    }
                  />
                  <Action
                    title={draft.recovery.digits ? "Remove Digits" : "Add Digits"}
                    icon={Icon.Hashtag}
                    onAction={() =>
                      commitDraft({ ...draft, recovery: { ...draft.recovery, digits: !draft.recovery.digits } })
                    }
                  />
                  <SharedActions controls={controls} includeCopy={false} includePasswordActions={false} />
                </ActionPanel>
              }
            />
            <List.Item
              id="recovery-separator"
              title="Separator"
              subtitle={
                draft.recovery.separator === "" ? "None" : draft.recovery.separator === " " ? "Space" : "Hyphen"
              }
              icon={Icon.Minus}
              detail={recoveryDetail()}
              accessories={errorAccessory(fieldError(errors, "recoverySeparator"))}
              actions={
                <ActionPanel>
                  <ChoiceAction
                    title="Hyphen"
                    selected={draft.recovery.separator === "-"}
                    onSelect={() => commitDraft({ ...draft, recovery: { ...draft.recovery, separator: "-" } })}
                  />
                  <ChoiceAction
                    title="Space"
                    selected={draft.recovery.separator === " "}
                    onSelect={() => commitDraft({ ...draft, recovery: { ...draft.recovery, separator: " " } })}
                  />
                  <ChoiceAction
                    title="None"
                    selected={draft.recovery.separator === ""}
                    onSelect={() => commitDraft({ ...draft, recovery: { ...draft.recovery, separator: "" } })}
                  />
                  <SharedActions controls={controls} includeCopy={false} includePasswordActions={false} />
                </ActionPanel>
              }
            />
            <ToggleRow
              id="recovery-unique"
              title="Unique Codes"
              enabled={draft.recovery.unique}
              detail={recoveryDetail()}
              controls={controls}
              includePasswordActions={false}
              onToggle={() =>
                commitDraft({ ...draft, recovery: { ...draft.recovery, unique: !draft.recovery.unique } })
              }
            />
          </>
        ) : null}
        {showsAdvancedSettings(draft.type) ? (
          <List.Item
            id="advanced"
            title="Advanced Random Settings"
            icon={Icon.Gear}
            detail={detail()}
            accessories={[{ icon: Icon.ChevronRight }]}
            actions={
              <ActionPanel>
                <Action
                  title="Open Advanced Random Settings"
                  icon={Icon.Gear}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "." }}
                  onAction={() => controls.onAdvanced?.()}
                />
                <SharedActions controls={controls} includeAdvanced={false} />
              </ActionPanel>
            }
          />
        ) : null}
      </List.Section>
    </List>
  );
}

function sizeSubtitle(draft: PasswordDraft, config: PasswordConfig | null): string {
  if (draft.type === "memorable") {
    return `${config?.memorable.wordCount ?? draft.memorable.wordCount} words`;
  }
  if (draft.type === "pin") {
    return `${config?.pin.length ?? draft.pin.length} digits`;
  }
  return `${config?.random.length ?? draft.random.length} characters`;
}

function sizeError(errors: readonly FieldError[], draft: PasswordDraft) {
  const message = fieldError(
    errors,
    draft.type === "memorable" ? "wordCount" : draft.type === "pin" ? "pinLength" : "length",
  );
  return message ? [{ text: message }] : undefined;
}

function errorAccessory(message: string | undefined) {
  return message ? [{ text: message }] : undefined;
}

function typeTitle(type: GeneratorMode): string {
  switch (type) {
    case "memorable":
      return "Memorable";
    case "pin":
      return "PIN";
    case "pattern":
      return "Pattern";
    case "recovery":
      return "Recovery Codes";
    case "random":
      return "Random";
    default:
      return assertNever(type);
  }
}

function typeIcon(type: GeneratorMode): Image.ImageLike {
  switch (type) {
    case "memorable":
      return Icon.QuotationMarks;
    case "pin":
      return Icon.Hashtag;
    case "pattern":
      return Icon.Text;
    case "recovery":
      return Icon.Key;
    case "random":
      return Icon.Shuffle;
    default:
      return assertNever(type);
  }
}

function ToggleRow(props: {
  id: string;
  title: string;
  enabled: boolean;
  detail: ReactElement;
  controls: CommandControls;
  onToggle: () => void;
  error?: string;
  includePasswordActions?: boolean;
}) {
  return (
    <List.Item
      id={props.id}
      title={props.title}
      subtitle={props.error}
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
          <SharedActions controls={props.controls} includePasswordActions={props.includePasswordActions} />
        </ActionPanel>
      }
    />
  );
}

function CustomNumberForm(props: {
  navigationTitle: string;
  fieldTitle: string;
  actionTitle: string;
  placeholder: string;
  minimum: number;
  maximum: number;
  initialValue: number;
  onSubmit: (value: number) => void;
}) {
  const { pop } = useNavigation();
  const [value, setValue] = useState(String(props.initialValue));
  const valueText = value.trim();
  const parsed = /^[0-9]+$/.test(valueText) ? Number(valueText) : Number.NaN;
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
        id="customNumber"
        title={props.fieldTitle}
        placeholder={props.placeholder}
        value={value}
        error={error}
        info={`Whole number from ${props.minimum} to ${props.maximum}.`}
        autoFocus
        onChange={setValue}
      />
    </Form>
  );
}

function CustomTextForm(props: {
  navigationTitle: string;
  fieldTitle: string;
  actionTitle: string;
  placeholder: string;
  initialValue: string;
  info?: string;
  onSubmit: (value: string) => void;
}) {
  const { pop } = useNavigation();
  const [value, setValue] = useState(props.initialValue);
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
              props.onSubmit(value);
              pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="value"
        title={props.fieldTitle}
        placeholder={props.placeholder}
        value={value}
        info={props.info}
        autoFocus
        onChange={setValue}
      />
    </Form>
  );
}

function CustomSeparatorForm(props: { initialValue: string; onSubmit: (separator: string) => void }) {
  const { pop } = useNavigation();
  const [value, setValue] = useState(props.initialValue);
  const error = memorableSeparatorError({
    separator: value,
    useFullWords: true,
    capitalization: "lower",
    minWordLength: 1,
    maxWordLength: 32,
    wordListId: "eff-short-2",
  });

  return (
    <Form
      enableDrafts={false}
      navigationTitle="Custom Separator"
      actions={
        <ActionPanel>
          <Action
            title="Set Separator"
            icon={Icon.Check}
            onAction={() => {
              if (error || value === "" || value === "digit") {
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
        id="customSeparator"
        title="Separator"
        placeholder="_"
        value={value}
        error={
          value === "" || value === "digit" ? "Enter a symbol, or choose None or Random Digit from the list." : error
        }
        info="Up to 8 symbols, digits, or spaces. Letters are not allowed, and the text cannot appear inside a word."
        autoFocus
        onChange={setValue}
      />
    </Form>
  );
}

function ChoiceAction(props: { title: string; icon?: Image.ImageLike; selected: boolean; onSelect: () => void }) {
  return (
    <Action
      title={props.title}
      icon={props.selected ? Icon.Checkmark : (props.icon ?? Icon.Circle)}
      onAction={props.onSelect}
    />
  );
}

function CopyAction(props: { controls: CommandControls; shortcut?: Keyboard.Shortcut }) {
  return (
    <Action
      title="Copy Password"
      icon={Icon.Clipboard}
      shortcut={props.shortcut}
      onAction={() => {
        void props.controls.gate.run(async (token) => {
          const currentPassword = props.controls.passwordRef.current;
          if (!props.controls.gate.isCurrent(token) || currentPassword === null) {
            return;
          }
          if (!(await props.controls.flushCurrent(token, currentPassword))) {
            return;
          }
          try {
            await Clipboard.copy(currentPassword, concealedCopyOptions());
            await closeMainWindow();
            await showHUD("Password copied");
          } catch {
            await showFailure("copy");
          }
        });
      }}
    />
  );
}

function SharedActions(props: {
  controls: CommandControls;
  includeCopy?: boolean;
  includeAdvanced?: boolean;
  includePasswordActions?: boolean;
}) {
  const controls = props.controls;
  const passwordActions = props.includePasswordActions !== false;
  return (
    <>
      {props.includeCopy === false ? null : <CopyAction controls={controls} />}
      {passwordActions ? (
        <>
          <Action
            title="Paste Password"
            icon={Icon.TextCursor}
            shortcut={PASTE_SHORTCUT}
            onAction={() => {
              void controls.gate.run(async (token) => {
                const currentPassword = controls.passwordRef.current;
                if (!controls.gate.isCurrent(token) || currentPassword === null) {
                  return;
                }
                if (!(await controls.flushCurrent(token, currentPassword))) {
                  return;
                }
                try {
                  await Clipboard.paste(currentPassword);
                } catch {
                  await showFailure("paste");
                }
              });
            }}
          />
          <Action
            title="Regenerate Password"
            icon={Icon.RotateClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={() => {
              void controls.gate.run(async (token) => {
                const currentConfig = controls.configRef.current;
                if (!controls.gate.isCurrent(token) || currentConfig === null) {
                  return;
                }
                const generated = createPassword(currentConfig);
                if (!controls.gate.isCurrent(token)) {
                  return;
                }
                if (!generated) {
                  controls.onClear();
                  await showFailure("generate");
                  return;
                }
                controls.onRegenerated(generated);
              });
            }}
          />
          <Action
            title="Copy and Regenerate"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Copy}
            onAction={() => {
              void controls.gate.run(async (token) => {
                const currentPassword = controls.passwordRef.current;
                const currentConfig = controls.configRef.current;
                if (!controls.gate.isCurrent(token) || currentPassword === null || currentConfig === null) {
                  return;
                }
                if (!(await controls.flushCurrent(token, currentPassword))) {
                  return;
                }
                try {
                  await Clipboard.copy(currentPassword, concealedCopyOptions());
                } catch {
                  await showFailure("copy");
                  return;
                }
                if (!controls.gate.isCurrent(token)) {
                  return;
                }
                const generated = createPassword(currentConfig);
                if (!controls.gate.isCurrent(token)) {
                  return;
                }
                if (!generated) {
                  controls.onClear();
                  await showFailure("generate");
                  return;
                }
                controls.onRegenerated(generated);
                await showToast({ style: Toast.Style.Success, title: "Password copied" });
              });
            }}
          />
        </>
      ) : null}
      <Action
        title={controls.visible ? "Hide Password" : "Show Password"}
        icon={controls.visible ? Icon.EyeDisabled : Icon.Eye}
        shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
        onAction={controls.onToggleVisibility}
      />
      <Action title="Save Visibility Default" icon={Icon.Gear} onAction={controls.onSaveVisibility} />
      {controls.configRef.current && isPasswordType(controls.configRef.current.type) ? (
        <ActionPanel.Submenu title="Generate Alternatives" icon={Icon.AppWindowList}>
          {[5, 10, 20].map((count) => (
            <Action
              key={count}
              title={`${count} Alternatives`}
              icon={Icon.List}
              onAction={() => {
                const config = controls.configRef.current;
                if (!config || !isPasswordType(config.type)) {
                  return;
                }
                const validated = validateConfig(config);
                if (!validated.ok || !isPasswordType(validated.config.type)) {
                  return;
                }
                void launchExtensionCommand({
                  name: "bulk-generate-passwords",
                  context: { config: validated.config, count },
                });
              }}
            />
          ))}
        </ActionPanel.Submenu>
      ) : (
        <Action
          title="Recovery Codes Stay in This Command"
          icon={Icon.Info}
          onAction={() =>
            void showSafeFailure(
              "Recovery codes stay in Offline Password Generator. Bulk generation is for one password per row.",
            )
          }
        />
      )}
      {props.includeAdvanced === false || controls.onAdvanced === null ? null : (
        <Action
          title="Open Advanced Random Settings"
          icon={Icon.Gear}
          shortcut={{ modifiers: ["cmd", "shift"], key: "." }}
          onAction={controls.onAdvanced}
        />
      )}
      {controls.decreased ? (
        <Action
          title="Decrease Size"
          icon={Icon.Minus}
          shortcut={{ modifiers: ["opt"], key: "arrowDown" }}
          onAction={() => controls.onApply(controls.decreased as PasswordConfig)}
        />
      ) : null}
      {controls.increased ? (
        <Action
          title="Increase Size"
          icon={Icon.Plus}
          shortcut={{ modifiers: ["opt"], key: "arrowUp" }}
          onAction={() => controls.onApply(controls.increased as PasswordConfig)}
        />
      ) : null}
      <Action
        title="Reset to Defaults"
        icon={Icon.ArrowCounterClockwise}
        shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
        style={Action.Style.Destructive}
        onAction={controls.onReset}
      />
    </>
  );
}
