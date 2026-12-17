import {
  Action,
  ActionPanel,
  Form,
  List,
  showToast,
  Toast,
  getPreferenceValues,
  openExtensionPreferences,
  useNavigation,
  confirmAlert,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import {
  discoverConfig,
  loadConfig,
  patchValue,
  rawValue,
  saveConfig,
  Snapshot,
  entries,
  removeRule,
} from "./lib/config-file";
import { settings, Setting, validateValue } from "./lib/settings";

function Edit({
  field,
  path,
  snapshot,
  onSave,
}: {
  field: Setting;
  path: string[];
  snapshot: Snapshot;
  onSave: (s: Snapshot) => void;
}) {
  const current = rawValue(snapshot.text, path);
  const [value, setValue] = useState(current ?? "");
  const [unset, setUnset] = useState(current === undefined);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const { pop } = useNavigation();
  const boolean = /boolean|^bool$/i.test(field.type);
  return (
    <Form
      navigationTitle={path.join(".")}
      isLoading={saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Setting"
            onSubmit={async () => {
              if (saving) return;
              try {
                if (!unset) validateValue(field, value);
                if (
                  unset &&
                  field.section === "windows" &&
                  field.key === "title"
                )
                  throw new Error(
                    "Window rules require a title. Delete the rule instead.",
                  );
                setSaving(true);
                const next = await saveConfig(
                  snapshot,
                  patchValue(snapshot.text, path, unset ? undefined : value),
                );
                onSave(next);
                await showToast({
                  style: Toast.Style.Success,
                  title: "Configuration saved",
                  message: "Paneru watches this file for changes.",
                });
                pop();
              } catch (e) {
                setError(String(e));
              } finally {
                setSaving(false);
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description title="Configuration" text={snapshot.path} />
      <Form.Description text={field.description.replace(/`/g, "")} />
      <Form.Checkbox
        id="unset"
        label="Use Paneru default (remove override)"
        value={unset}
        onChange={(v) => {
          setUnset(v);
          if (!v && !value && boolean) setValue("false");
        }}
      />
      {!unset &&
        (boolean ? (
          <Form.Dropdown
            id="value"
            title="Value"
            value={value || "false"}
            onChange={(v) => {
              setValue(v);
              setError(undefined);
            }}
          >
            <Form.Dropdown.Item value="true" title="Enabled" />
            <Form.Dropdown.Item value="false" title="Disabled" />
          </Form.Dropdown>
        ) : (
          <Form.TextArea
            id="value"
            title={`Value (${field.type})`}
            placeholder={`Enter a TOML ${field.type} for ${field.key}`}
            value={value}
            onChange={(v) => {
              setValue(v);
              setError(undefined);
            }}
            error={error}
            info="Use TOML syntax: quoted strings, decimal floats, or arrays. Only this value is changed."
          />
        ))}
      {error && <Form.Description title="Cannot Save" text={error} />}
      <Form.Description
        title="Documented Default"
        text={field.default || "Not specified"}
      />
    </Form>
  );
}
function AddRule({
  snapshot,
  onSave,
}: {
  snapshot: Snapshot;
  onSave: (s: Snapshot) => void;
}) {
  const [error, setError] = useState<string>();
  const { pop } = useNavigation();
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Add Window Rule"
            onSubmit={async (v: { name: string; title: string }) => {
              try {
                if (!v.name.trim() || !v.title)
                  throw new Error("Enter a rule name and title regex.");
                if (
                  entries(snapshot.text).some(
                    (e) => e.path[0] === "windows" && e.path[1] === v.name,
                  )
                )
                  throw new Error("That rule already exists.");
                const next = await saveConfig(
                  snapshot,
                  patchValue(
                    snapshot.text,
                    ["windows", v.name, "title"],
                    JSON.stringify(v.title),
                  ),
                );
                onSave(next);
                pop();
              } catch (e) {
                setError(String(e));
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField id="name" title="Rule Name" placeholder="browser" />
      <Form.TextField
        id="title"
        title="Title Regex"
        placeholder="^Firefox.*"
        info="Paneru uses Rust regex syntax."
      />
      {error && <Form.Description text={error} />}
    </Form>
  );
}

async function loadSnapshot() {
  const { configPath } = getPreferenceValues<Preferences>();
  return loadConfig(await discoverConfig(configPath));
}

export default function Configure() {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const { error, isLoading, revalidate } = usePromise(loadSnapshot, [], {
    onData: setSnapshot,
    onError: async (error) => {
      await showFailureToast(error, { title: "Cannot Load Configuration" });
    },
  });
  function reload() {
    void revalidate();
  }
  if (!snapshot)
    return (
      <List isLoading={isLoading}>
        <List.EmptyView
          title={error ? "Cannot Load Configuration" : "Loading"}
          description={error?.message}
          actions={
            <ActionPanel>
              <Action
                title="Open Extension Preferences"
                onAction={openExtensionPreferences}
              />
              <Action title="Retry" onAction={reload} />
            </ActionPanel>
          }
        />
      </List>
    );
  const rules = [
    ...new Set(
      entries(snapshot.text)
        .filter((e) => e.path[0] === "windows" && e.path.length >= 3)
        .map((e) => e.path[1]),
    ),
  ];
  const fields = settings.flatMap((field) =>
    field.section === "windows"
      ? rules.map((rule) => ({ field, path: ["windows", rule, field.key] }))
      : [{ field, path: [...field.section.split("."), field.key] }],
  );
  // Native dimming and overlay dimming share the same TOML keys.
  const unique = fields.filter(
    (v, i, a) =>
      a.findIndex((x) => JSON.stringify(x.path) === JSON.stringify(v.path)) ===
      i,
  );
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search configuration settings…"
    >
      {error && <List.Item title="Reload Error" subtitle={error.message} />}
      <List.Item
        title="Add Window Rule"
        subtitle={snapshot.path}
        actions={
          <ActionPanel>
            <Action.Push
              title="Add Window Rule"
              target={<AddRule snapshot={snapshot} onSave={setSnapshot} />}
            />
            <Action title="Reload Configuration" onAction={reload} />
            <Action.Open
              title="Open Configuration File"
              target={snapshot.path}
            />
          </ActionPanel>
        }
      />
      {[...new Set(unique.map((x) => x.field.group))].map((group) => (
        <List.Section key={group} title={group}>
          {unique
            .filter((x) => x.field.group === group)
            .map(({ field, path }) => (
              <List.Item
                key={path.join(".")}
                title={path.join(".")}
                subtitle={rawValue(snapshot.text, path) ?? "Paneru default"}
                keywords={[field.description]}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="Edit Setting"
                      target={
                        <Edit
                          field={field}
                          path={path}
                          snapshot={snapshot}
                          onSave={setSnapshot}
                        />
                      }
                    />
                    {field.section === "windows" && (
                      <Action
                        title="Delete Window Rule"
                        style={Action.Style.Destructive}
                        onAction={async () => {
                          if (
                            await confirmAlert({
                              title: `Delete rule ${path[1]}?`,
                              message:
                                "This removes the entire rule from your TOML configuration.",
                            })
                          ) {
                            try {
                              setSnapshot(
                                await saveConfig(
                                  snapshot,
                                  removeRule(snapshot.text, path[1]),
                                ),
                              );
                            } catch (e) {
                              await showFailureToast(e, {
                                title: "Could Not Delete Rule",
                              });
                            }
                          }
                        }}
                      />
                    )}
                    <Action title="Reload Configuration" onAction={reload} />
                    <Action.Open
                      title="Open Configuration File"
                      target={snapshot.path}
                    />
                  </ActionPanel>
                }
              />
            ))}
        </List.Section>
      ))}
    </List>
  );
}
