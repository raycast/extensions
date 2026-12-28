import { Action, ActionPanel, Form, Icon, showToast, Toast } from "@raycast/api";
import { useState } from "react";
import { relic } from "../lib/client";
import { generateAndCopy, useFinish } from "../lib/feedback";
import { kindLabel, type NewItemKind, toVaultInput } from "../lib/vault";
import { showError } from "./errors";

const KINDS: NewItemKind[] = ["api", "login", "secret", "note"];
const VALUE_TITLES: Record<NewItemKind, string> = {
  api: "API Key",
  login: "Password",
  secret: "Value",
  note: "Note",
};

type Errors = Partial<Record<"name" | "username" | "value", string>>;

export function VaultForm({ onSaved }: { onSaved?: () => void }) {
  const finish = useFinish(onSaved);
  const [kind, setKind] = useState<NewItemKind>("api");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [value, setValue] = useState("");
  const [url, setUrl] = useState("");
  const [expiresAt, setExpiresAt] = useState<Date | null>(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Errors>({});

  function changeKind(next: NewItemKind) {
    // A note shows its text, so a value typed in a masked field must not carry over.
    if (next === "note" && kind !== "note") setValue("");
    setKind(next);
    setErrors({});
  }

  async function submit() {
    if (saving) return;
    const found: Errors = {};
    if (!name.trim()) found.name = "Enter a name";
    if (kind === "login" && !username.trim()) found.username = "Enter a username";
    if (!value) found.value = "Enter a value";
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      await showToast({ style: Toast.Style.Animated, title: "Encrypting and saving" });
      await relic.addVaultItem(toVaultInput({ kind, name, username, value, url, expiresAt }));
      await finish(`Saved ${name.trim()} to your vault`);
    } catch (error) {
      await showError(error);
    } finally {
      setSaving(false);
    }
  }

  const valueProps = {
    id: "value",
    title: VALUE_TITLES[kind],
    value,
    error: errors.value,
    onChange: (next: string) => {
      setValue(next);
      setErrors((current) => ({ ...current, value: undefined }));
    },
  };

  return (
    <Form
      isLoading={saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Item" icon={Icon.Check} onSubmit={submit} />
          {(kind === "login" || kind === "secret") && (
            <Action
              title="Generate and Copy Value"
              icon={Icon.Wand}
              shortcut={{ modifiers: ["cmd"], key: "g" }}
              onAction={() =>
                generateAndCopy(kind === "login" ? "password" : "token")
                  .then(valueProps.onChange)
                  .catch(showError)
              }
            />
          )}
        </ActionPanel>
      }
    >
      <Form.Dropdown id="kind" title="Kind" value={kind} onChange={(next) => changeKind(next as NewItemKind)}>
        {KINDS.map((option) => (
          <Form.Dropdown.Item key={option} value={option} title={kindLabel(option)} />
        ))}
      </Form.Dropdown>
      <Form.TextField
        id="name"
        title="Name"
        placeholder="Stripe test key"
        value={name}
        error={errors.name}
        onChange={(next) => {
          setName(next);
          setErrors((current) => ({ ...current, name: undefined }));
        }}
      />
      {kind === "login" && (
        <Form.TextField
          id="username"
          title="Username"
          placeholder="you@example.com"
          value={username}
          error={errors.username}
          onChange={(next) => {
            setUsername(next);
            setErrors((current) => ({ ...current, username: undefined }));
          }}
        />
      )}
      {kind === "note" ? (
        <Form.TextArea {...valueProps} placeholder="Recovery codes" />
      ) : (
        <Form.PasswordField {...valueProps} placeholder="Enter a value" />
      )}
      {(kind === "login" || kind === "api") && (
        <Form.TextField id="url" title="URL" placeholder="https://example.com" value={url} onChange={setUrl} />
      )}
      {kind !== "note" && (
        <Form.DatePicker id="expiresAt" title="Expires" min={new Date()} value={expiresAt} onChange={setExpiresAt} />
      )}
    </Form>
  );
}
