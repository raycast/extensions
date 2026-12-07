import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { useState } from "react";
import { entryNameError, renameChanges } from "../lib/entries";
import { ApiKeyMode, buildProvider, describeProvider, ProviderFormValues, providerFormValues } from "../lib/forms";
import { diffToChanges } from "../lib/migrations";
import { findOpencode } from "../lib/opencode-cli";
import { contractHome } from "../lib/paths";
import { preferences, secretsDir } from "../lib/raycast";
import type { Scope, ScopeState } from "../lib/scope";
import { moveSecretToFile } from "../lib/secrets";
import { PROVIDER_PACKAGES } from "../lib/suggestions";
import { commit } from "./commit";
import { EntryFormArgs, EntryList } from "./EntryList";
import { nestedView } from "./routes";
import { SectionHeader } from "./SectionHeader";
import { editorFor } from "../lib/values";
import { schemaAt } from "../lib/schema";

const BASE = ["providers"];
const CUSTOM_PACKAGE = "__custom__";

/** Open Terminal with `opencode auth login`, which stores credentials in OpenCode's own store. */
export async function openLoginInTerminal() {
  const binary = findOpencode(preferences().opencodePath);
  if (!binary) {
    await showToast({
      style: Toast.Style.Failure,
      title: "OpenCode not found",
      message: "Install OpenCode or set its path in the extension preferences.",
    });
    return;
  }
  // The path is passed as an argument and quoted by AppleScript, never spliced into the script.
  await runAppleScript(
    `on run argv
  set command to (quoted form of (item 1 of argv)) & " auth login"
  tell application "Terminal"
    activate
    do script command
  end tell
end run`,
    [binary],
  );
}

export function ProviderList({ scope, keys, onDidChange }: { scope: Scope; keys: string[]; onDidChange?: () => void }) {
  return (
    <EntryList
      scope={scope}
      path={BASE}
      title="Providers"
      noun="Provider"
      icon={Icon.Network}
      describe={describeProvider}
      renderForm={(args) => <ProviderForm {...args} />}
      header={(state: ScopeState, changed) => (
        <SectionHeader state={state} title="Providers & Models" keys={keys} changed={changed} />
      )}
      extraActions={(row, state, changed) => {
        const schema = state.schema.schema;
        const modelsPath = [...row.path, "models"];
        const node = schemaAt(schema, modelsPath, state.doc.data);
        const models = node
          ? nestedView(scope, modelsPath, editorFor(schema, node, undefined), `${row.name} Models`, changed)
          : undefined;
        const all = schemaAt(schema, row.path, state.doc.data);
        return (
          <>
            {row.own && models && (
              <Action.Push
                title="Edit Model Details"
                icon={Icon.ComputerChip}
                shortcut={{ modifiers: ["cmd"], key: "m" }}
                target={models}
              />
            )}
            {row.own && all && (
              <Action.Push
                title="All Provider Settings"
                icon={Icon.Gear}
                shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
                target={nestedView(scope, row.path, editorFor(schema, all, row.value), row.name, changed)}
              />
            )}
            <Action title="Log in with OpenCode" icon={Icon.Key} onAction={openLoginInTerminal} />
          </>
        );
      }}
      onDidChange={onDidChange}
    />
  );
}

const KEY_MODES: { value: ApiKeyMode; title: string }[] = [
  { value: "none", title: "None, or Logged In with OpenCode" },
  { value: "env", title: "Environment Variable" },
  { value: "file", title: "Private File (Recommended for Pasted Keys)" },
  { value: "plain", title: "In This Config File" },
];

export function ProviderForm({ state, name, value, existing, onSaved }: EntryFormArgs) {
  const { pop } = useNavigation();
  const [id, setId] = useState(name ?? "");
  const [values, setValues] = useState<ProviderFormValues>(() => providerFormValues(value));
  const [customPackage, setCustomPackage] = useState(
    values.package && !PROVIDER_PACKAGES.includes(values.package) ? values.package : "",
  );
  const [packageChoice, setPackageChoice] = useState(
    values.package === "" ? "" : PROVIDER_PACKAGES.includes(values.package) ? values.package : CUSTOM_PACKAGE,
  );
  const [errors, setErrors] = useState<Partial<Record<keyof ProviderFormValues | "id", string>>>({});

  function field<K extends keyof ProviderFormValues>(key: K) {
    return {
      id: key,
      value: values[key],
      error: errors[key],
      onChange: (next: ProviderFormValues[K]) => {
        setValues((v) => ({ ...v, [key]: next }));
        setErrors((e) => ({ ...e, [key]: undefined }));
      },
    };
  }

  async function submit() {
    const idError = entryNameError(id, existing, name);
    const pkg = packageChoice === CUSTOM_PACKAGE ? customPackage.trim() : packageChoice;
    const formValues = { ...values, package: pkg };
    // Check everything (including a blank key) before the key file is written.
    const check = buildProvider(value, formValues, values.apiKeyMode === "file" ? "{file:pending}" : undefined);
    if (idError || !check.value) {
      setErrors({ ...check.errors, id: idError });
      return;
    }
    let reference: string | undefined;
    if (values.apiKeyMode === "file") {
      const move = await moveSecretToFile(values.apiKey.trim(), [...BASE, id, "settings", "apiKey"], secretsDir());
      reference = String(move.change.value);
      await showToast({ style: Toast.Style.Success, title: `Key saved to ${contractHome(move.file)}` });
    }
    const built = buildProvider(value, formValues, reference);
    if (!built.value) return setErrors(built.errors);
    const changes =
      name && name !== id
        ? renameChanges(BASE, name, id, built.value)
        : name
          ? diffToChanges(value, built.value, [...BASE, id])
          : [{ path: [...BASE, id], value: built.value }];
    if (await commit(state.scope, changes, name ? `Saved ${id}` : `Added ${id}`)) {
      onSaved();
      pop();
    }
  }

  const keyModes =
    values.apiKeyMode === "keep" ? [{ value: "keep" as const, title: "Keep Current Key" }, ...KEY_MODES] : KEY_MODES;

  return (
    <Form
      navigationTitle={name ? `Edit ${name}` : "Add Provider"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={name ? "Save Provider" : "Add Provider"} icon={Icon.Check} onSubmit={submit} />
          <Action title="Log in with OpenCode" icon={Icon.Key} onAction={openLoginInTerminal} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="id"
        title="Provider ID"
        placeholder="acme"
        value={id}
        error={errors.id}
        info="Models are referred to as <provider-id>/<model-id>. Use a built-in ID (e.g. anthropic) to change a built-in provider."
        onChange={(v) => {
          setId(v);
          setErrors((e) => ({ ...e, id: undefined }));
        }}
      />
      <Form.TextField title="Display Name" placeholder="Optional" {...field("name")} />
      <Form.Dropdown id="package" title="API Type" value={packageChoice} onChange={setPackageChoice}>
        <Form.Dropdown.Item title="Built-in / Not Set" value="" />
        {PROVIDER_PACKAGES.map((pkg) => (
          <Form.Dropdown.Item key={pkg} title={pkg.replace("@opencode/ai/providers/", "")} value={pkg} />
        ))}
        <Form.Dropdown.Item title="Other Package…" value={CUSTOM_PACKAGE} />
      </Form.Dropdown>
      {packageChoice === CUSTOM_PACKAGE && (
        <Form.TextField
          id="customPackage"
          title="Package"
          placeholder="aisdk:@ai-sdk/openai-compatible"
          value={customPackage}
          onChange={setCustomPackage}
        />
      )}
      <Form.TextField title="Base URL" placeholder="https://api.example.com/v1" {...field("baseURL")} />
      <Form.Separator />
      <Form.Dropdown
        title="API Key"
        {...field("apiKeyMode")}
        onChange={(v) => field("apiKeyMode").onChange(v as ApiKeyMode)}
        info="OpenCode can also store keys itself: choose None and use Log in with OpenCode."
      >
        {keyModes.map((mode) => (
          <Form.Dropdown.Item key={mode.value} title={mode.title} value={mode.value} />
        ))}
      </Form.Dropdown>
      {values.apiKeyMode === "env" && (
        <Form.TextField title="Variable Name" placeholder="ACME_API_KEY" {...field("envName")} />
      )}
      {(values.apiKeyMode === "file" || values.apiKeyMode === "plain") && (
        <Form.PasswordField title="Key" placeholder="Paste the API key" {...field("apiKey")} />
      )}
      {values.apiKeyMode === "file" && (
        <Form.Description
          text={`The key is written to ${contractHome(secretsDir())} (readable only by you) and the config refers to it with {file:…}.`}
        />
      )}
      {values.apiKeyMode === "plain" && (
        <Form.Description text="⚠️ The key is stored in the config file. Don't commit or share it." />
      )}
      <Form.Separator />
      <Form.TextArea
        title="Models"
        placeholder={"acme-large = Acme Large\nacme-small"}
        info="One model ID per line, optionally followed by = Display Name. Removing a line removes the model."
        {...field("models")}
      />
      <Form.TextArea
        title="Headers"
        placeholder="X-Team: platform"
        info="One Name: value per line, sent with every request."
        {...field("headers")}
      />
    </Form>
  );
}
