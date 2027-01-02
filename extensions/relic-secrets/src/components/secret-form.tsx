import { Action, ActionPanel, Alert, confirmAlert, Form, Icon, showToast, Toast } from "@raycast/api";
import { useState } from "react";
import { relic } from "../lib/client";
import { generateAndCopy, useFinish } from "../lib/feedback";
import type { Project, Scope } from "../lib/relic";
import { findSelection } from "../lib/selection";
import { EnvironmentFormDropdown } from "./environments";
import { showError } from "./errors";

const KEY_PATTERN = /^\w{1,100}$/;

interface SecretFormProps {
  projects: Project[];
  isLoading?: boolean;
  environmentId?: string;
  folder?: string | null;
  /** The secret to replace. Its place, name, and scope stay fixed. */
  existing?: { key: string; scope: Scope };
  onSaved?: () => void;
}

export function SecretForm(props: SecretFormProps) {
  const { existing } = props;
  const finish = useFinish(props.onSaved);
  const projects = props.projects.filter((project) => project.canEdit && project.environments.length > 0);
  // Kept from the start, so a refresh of the projects never changes where the secret goes.
  const [chosenId, setChosenId] = useState(props.environmentId ?? projects[0]?.environments[0]?.id ?? "");
  const [folder, setFolder] = useState(props.folder ?? "");
  const [key, setKey] = useState(existing?.key ?? "");
  const [value, setValue] = useState("");
  const [scope, setScope] = useState<Scope>(existing?.scope ?? "shared");
  const [multiline, setMultiline] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<{ key?: string; value?: string }>({});

  const environmentId = chosenId || (projects[0]?.environments[0]?.id ?? "");
  const selection = findSelection(projects, environmentId);
  const folders = selection?.environment.folders ?? [];

  async function submit() {
    if (saving || props.isLoading) return;
    const found = {
      key: KEY_PATTERN.test(key) ? undefined : "Use up to 100 letters, numbers, and underscores",
      value: value ? undefined : "Enter a value",
    };
    setErrors(found);
    if (found.key || found.value) return;
    if (!selection) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No environment to save to",
        message: "Create one in Relic first.",
      });
      return;
    }

    const { project, environment } = selection;
    const ref = {
      projectId: project.id,
      environment: environment.name,
      folder: folder || null,
      key,
      scope,
    };
    setSaving(true);
    try {
      if (!existing) {
        await showToast({ style: Toast.Style.Animated, title: "Checking name" });
        const names = await relic.secretNames(ref);
        const taken = names.some((secret) => secret.name === key && secret.folder === ref.folder);
        const replace =
          !taken ||
          (await confirmAlert({
            title: `Replace ${key}?`,
            message: `${project.name} / ${environment.name} already has this secret. The old value stays in its history.`,
            primaryAction: { title: "Replace", style: Alert.ActionStyle.Destructive },
          }));
        if (!replace) {
          await showToast({ style: Toast.Style.Success, title: "Nothing changed" });
          return;
        }
      }
      await showToast({ style: Toast.Style.Animated, title: "Encrypting and saving" });
      await relic.setSecret(ref, value);
      await finish(`Saved ${key} to ${project.name} / ${environment.name}`);
    } catch (error) {
      await showError(error);
    } finally {
      setSaving(false);
    }
  }

  const valueProps = {
    id: "value",
    title: "Value",
    value,
    error: errors.value,
    onChange: (next: string) => {
      setValue(next);
      setErrors((current) => ({ ...current, value: undefined }));
    },
  };

  return (
    <Form
      navigationTitle={existing ? `Edit ${existing.key}` : undefined}
      isLoading={props.isLoading || saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Secret" icon={Icon.Check} onSubmit={submit} />
          <Action
            title="Generate and Copy Value"
            icon={Icon.Wand}
            shortcut={{ modifiers: ["cmd"], key: "g" }}
            onAction={() => generateAndCopy("token").then(valueProps.onChange).catch(showError)}
          />
          <Action
            title={multiline ? "Hide Value" : "Show Value on Multiple Lines"}
            icon={multiline ? Icon.EyeDisabled : Icon.Eye}
            shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
            onAction={() => setMultiline(!multiline)}
          />
        </ActionPanel>
      }
    >
      {existing && selection ? (
        <Form.Description
          title="Secret"
          text={[selection.project.name, selection.environment.name, folder, key].filter(Boolean).join(" / ")}
        />
      ) : (
        <>
          <EnvironmentFormDropdown
            projects={projects}
            value={environmentId}
            onChange={(next) => {
              setChosenId(next);
              if (next !== environmentId) setFolder("");
            }}
          />
          {folders.length > 0 && (
            <Form.Dropdown id="folder" title="Folder" value={folder} onChange={setFolder}>
              <Form.Dropdown.Item value="" title="No Folder" />
              {folders.map(({ id, name }) => (
                <Form.Dropdown.Item key={id} value={name} title={name} icon={Icon.Folder} />
              ))}
            </Form.Dropdown>
          )}
          <Form.TextField
            id="key"
            title="Name"
            placeholder="DATABASE_URL"
            value={key}
            error={errors.key}
            onChange={(next) => {
              setKey(next);
              setErrors((current) => ({ ...current, key: undefined }));
            }}
          />
        </>
      )}
      {multiline ? (
        <Form.TextArea {...valueProps} placeholder="Secret value" />
      ) : (
        <Form.PasswordField {...valueProps} placeholder="Secret value" />
      )}
      {!existing && (
        <Form.Dropdown id="scope" title="Scope" value={scope} onChange={(next) => setScope(next as Scope)}>
          <Form.Dropdown.Item value="shared" title="Shared" />
          <Form.Dropdown.Item value="server" title="Server" />
          <Form.Dropdown.Item value="client" title="Client" />
        </Form.Dropdown>
      )}
    </Form>
  );
}
