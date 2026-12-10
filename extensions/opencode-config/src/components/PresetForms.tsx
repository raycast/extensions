import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import fs from "node:fs/promises";
import path from "node:path";
import { useState } from "react";
import type { JsonObject } from "../lib/config-file";
import { migrateConfig } from "../lib/migrations";
import { ApplyMode, MODE_TITLES, parsePreset, pickKeys, Preset, scrubSecrets } from "../lib/presets";
import { loadExtensionSchema, savePreset } from "../lib/raycast";
import { loadScopeState, Scope, scopeDisplayName } from "../lib/scope";
import { findSecrets } from "../lib/secrets";
import { sectionsFor } from "../lib/sections";
import { validateConfig } from "../lib/validate";

const MODES: ApplyMode[] = ["merge", "replace-sections", "replace-all"];

async function checkConfig(preset: Pick<Preset, "kind" | "config">): Promise<string | undefined> {
  const { schema } = await loadExtensionSchema(preset.kind);
  const { issues } = validateConfig(schema, preset.config);
  if (issues.length === 0) return undefined;
  return issues
    .slice(0, 3)
    .map((i) => `${i.label}: ${i.message}`)
    .join("; ");
}

async function reportSaved(preset: Preset, replaced: { path: string; env?: string }[]) {
  if (replaced.length === 0) {
    await showToast({ style: Toast.Style.Success, title: `Saved preset "${preset.name}"` });
    return;
  }
  const withEnv = replaced.filter((r) => r.env);
  await showToast({
    style: Toast.Style.Success,
    title: `Saved "${preset.name}" without secrets`,
    message: withEnv.length
      ? `Set ${withEnv.map((r) => r.env).join(", ")} in your environment where you use this preset.`
      : `Removed ${replaced.map((r) => r.path).join(", ")}.`,
  });
}

/** Save some sections of a config file as a new preset. Secrets are never stored. */
export function SavePresetForm({ scope, onSaved }: { scope: Scope; onSaved?: (preset: Preset) => void }) {
  const { pop } = useNavigation();
  const { data: state, isLoading, error, revalidate } = usePromise(loadScopeState, [scope, loadExtensionSchema]);
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | undefined>();
  const [sectionIds, setSectionIds] = useState<string[] | undefined>();
  const [secretMode, setSecretMode] = useState<"env" | "remove">("env");
  const [convert, setConvert] = useState(true);
  const [mode, setMode] = useState<ApplyMode>("merge");
  const [description, setDescription] = useState("");

  const data = (state?.doc.data ?? {}) as JsonObject;
  const sections = state
    ? sectionsFor(scope.fileKind, state.schema.schema).filter((s) => s.keys.some((k) => data[k] !== undefined))
    : [];
  const chosen = sectionIds ?? sections.map((s) => s.id);
  const keys = sections.filter((s) => chosen.includes(s.id)).flatMap((s) => s.keys);
  const picked = pickKeys(data, keys);
  const secrets = findSecrets(picked);
  const outdated = state ? state.health.outdated.filter((u) => keys.includes(String(u.path[0]))).length : 0;

  async function submit() {
    if (!state) {
      // Without the file there is nothing to save; never report "choose a section" instead.
      await showFailureToast(error ?? new Error("The config file is still loading"), {
        title: "Couldn't read the config",
      });
      return;
    }
    if (!name.trim()) return setNameError("Enter a name");
    if (keys.length === 0) {
      await showToast({ style: Toast.Style.Failure, title: "Choose at least one section" });
      return;
    }
    let config = picked;
    if (convert && outdated > 0 && scope.fileKind === "opencode") config = migrateConfig(config).data;
    const scrubbed = scrubSecrets(config, secretMode);
    const preset = await savePreset({
      id: "",
      name: name.trim(),
      description: description.trim() || undefined,
      kind: scope.fileKind,
      config: scrubbed.config,
      defaultMode: mode,
    });
    await reportSaved(preset, scrubbed.replaced);
    onSaved?.(preset);
    pop();
  }

  return (
    <Form
      isLoading={isLoading}
      navigationTitle="Save as Preset"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Preset" icon={Icon.Check} onSubmit={submit} />
          {error && <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />}
        </ActionPanel>
      }
    >
      <Form.Description title="From" text={scopeDisplayName(scope)} />
      {error && !state && <Form.Description title="Error" text={`⚠️ Couldn't read this config: ${error.message}`} />}
      <Form.TextField
        id="name"
        title="Name"
        placeholder="Team Defaults"
        value={name}
        error={nameError}
        onChange={(v) => {
          setName(v);
          setNameError(undefined);
        }}
      />
      <Form.TextArea
        id="description"
        title="Description"
        placeholder="Optional"
        value={description}
        onChange={setDescription}
      />
      <Form.TagPicker id="sections" title="Sections" value={chosen} onChange={setSectionIds}>
        {sections.map((section) => (
          <Form.TagPicker.Item key={section.id} title={section.title} value={section.id} />
        ))}
      </Form.TagPicker>
      <Form.Description
        text={keys.length ? `Includes: ${Object.keys(picked).join(", ") || "nothing set"}` : "Nothing selected."}
      />
      <Form.Dropdown id="mode" title="Default Mode" value={mode} onChange={(v) => setMode(v as ApplyMode)}>
        {MODES.map((m) => (
          <Form.Dropdown.Item key={m} title={MODE_TITLES[m]} value={m} />
        ))}
      </Form.Dropdown>
      {secrets.length > 0 && (
        <Form.Dropdown
          id="secrets"
          title="Secrets"
          value={secretMode}
          onChange={(v) => setSecretMode(v as "env" | "remove")}
          info={`Found: ${secrets.map((s) => s.label).join(", ")}. Presets never store credentials.`}
        >
          <Form.Dropdown.Item title="Replace with {env:…} References" value="env" />
          <Form.Dropdown.Item title="Leave Them Out" value="remove" />
        </Form.Dropdown>
      )}
      {outdated > 0 && scope.fileKind === "opencode" && (
        <Form.Checkbox
          id="convert"
          label={`Convert ${outdated} outdated setting${outdated === 1 ? "" : "s"} to the V2 format`}
          value={convert}
          onChange={setConvert}
        />
      )}
    </Form>
  );
}

/** Edit a preset's name, description and settings. Built-in presets are saved as a copy. */
export function EditPresetForm({ preset, onSaved }: { preset: Preset; onSaved?: (preset: Preset) => void }) {
  const { pop } = useNavigation();
  const [name, setName] = useState(preset.builtIn ? `${preset.name} (Copy)` : preset.name);
  const [description, setDescription] = useState(preset.description ?? "");
  const [mode, setMode] = useState<ApplyMode>(preset.defaultMode ?? "merge");
  const [configText, setConfigText] = useState(JSON.stringify(preset.config, null, 2));
  const [errors, setErrors] = useState<{ name?: string; config?: string }>({});

  async function submit() {
    if (!name.trim()) return setErrors({ name: "Enter a name" });
    let config: unknown;
    try {
      config = JSON.parse(configText || "{}");
    } catch (error) {
      return setErrors({ config: `Invalid JSON: ${(error as Error).message}` });
    }
    if (!config || typeof config !== "object" || Array.isArray(config)) {
      return setErrors({ config: "Settings must be a JSON object" });
    }
    const draft = { kind: preset.kind, config: config as JsonObject };
    const problem = await checkConfig(draft);
    if (problem) return setErrors({ config: `OpenCode would reject this: ${problem}` });
    const scrubbed = scrubSecrets(draft.config, "env");
    const saved = await savePreset({
      ...preset,
      name: name.trim(),
      description: description.trim() || undefined,
      defaultMode: mode,
      config: scrubbed.config,
    });
    await reportSaved(saved, scrubbed.replaced);
    onSaved?.(saved);
    pop();
  }

  return (
    <Form
      navigationTitle={preset.builtIn ? `Copy ${preset.name}` : `Edit ${preset.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={preset.builtIn ? "Save as My Preset" : "Save Preset"}
            icon={Icon.Check}
            onSubmit={submit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        placeholder="Team Defaults"
        value={name}
        error={errors.name}
        onChange={(v) => {
          setName(v);
          setErrors({});
        }}
      />
      <Form.TextArea
        id="description"
        title="Description"
        placeholder="Optional"
        value={description}
        onChange={setDescription}
      />
      <Form.Description
        title="For"
        text={preset.kind === "cli" ? "CLI & TUI settings (cli.json)" : "OpenCode config (opencode.json)"}
      />
      <Form.Dropdown id="mode" title="Default Mode" value={mode} onChange={(v) => setMode(v as ApplyMode)}>
        {MODES.map((m) => (
          <Form.Dropdown.Item key={m} title={MODE_TITLES[m]} value={m} />
        ))}
      </Form.Dropdown>
      <Form.TextArea
        id="config"
        title="Settings"
        placeholder='{ "model": "provider/model" }'
        value={configText}
        error={errors.config}
        enableMarkdown={false}
        onChange={(v) => {
          setConfigText(v);
          setErrors({});
        }}
        info="The settings the preset applies, in the same format as the config file. Checked against the OpenCode schema."
      />
    </Form>
  );
}

/** Import a preset file or a plain opencode.json / cli.json. */
export function ImportPresetForm({ onSaved }: { onSaved?: (preset: Preset) => void }) {
  const { pop } = useNavigation();
  const [files, setFiles] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | undefined>();

  async function submit() {
    let source = text.trim();
    let fallback = name.trim() || "Imported Preset";
    if (files[0]) {
      source = await fs.readFile(files[0], "utf8");
      fallback = name.trim() || path.basename(files[0]).replace(/(\.opencode-preset)?\.jsonc?$/, "");
    }
    if (!source) return setError("Choose a file or paste JSON");
    let preset: Preset;
    try {
      preset = parsePreset(source, "", fallback);
    } catch (e) {
      return setError((e as Error).message);
    }
    if (name.trim()) preset.name = name.trim();
    const problem = await checkConfig(preset);
    if (problem) return setError(`OpenCode would reject these settings: ${problem}`);
    const scrubbed = scrubSecrets(preset.config, "env");
    const saved = await savePreset({ ...preset, config: scrubbed.config });
    await reportSaved(saved, scrubbed.replaced);
    onSaved?.(saved);
    pop();
  }

  return (
    <Form
      navigationTitle="Import Preset"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Import Preset" icon={Icon.Download} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="file"
        title="File"
        allowMultipleSelection={false}
        canChooseDirectories={false}
        value={files}
        error={error}
        onChange={(v) => {
          setFiles(v);
          setError(undefined);
        }}
        info="A preset exported from this extension, or any opencode.json / cli.json."
      />
      <Form.TextArea
        id="text"
        title="Or Paste JSON"
        placeholder='{ "model": "provider/model" }'
        value={text}
        enableMarkdown={false}
        onChange={(v) => {
          setText(v);
          setError(undefined);
        }}
      />
      <Form.TextField id="name" title="Name" placeholder="Taken from the file" value={name} onChange={setName} />
      <Form.Description text="Plain-text secrets are replaced with {env:…} references before saving." />
    </Form>
  );
}
