import { Action, ActionPanel, Alert, confirmAlert, Form, Icon, List, useNavigation } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { useMemo, useState } from "react";
import { showSafeFailure } from "./show-safe-failure";
import {
  IMPORT_INVALID,
  parseProfileTransfer,
  planProfileImport,
  readImportFile,
  type ImportAction,
  type ImportChoice,
  type PlannedImport,
} from "./lib/profile-transfer";
import { isBuiltinProfileId, type PasswordProfile } from "./lib/profiles";
import { type ProfileMeta } from "./lib/profile-meta";

export function ImportFileForm(props: { onText: (text: string) => void }) {
  const { pop } = useNavigation();
  const [files, setFiles] = useState<string[]>([]);
  return (
    <Form
      enableDrafts={false}
      navigationTitle="Import File"
      actions={
        <ActionPanel>
          <Action
            title="Read Import File"
            icon={Icon.Document}
            onAction={() => {
              const path = files[0];
              if (!path) {
                void showSafeFailure("Choose a JSON file.");
                return;
              }
              const read = readImportFile(path);
              if (!read.ok) {
                void showSafeFailure(read.message);
                return;
              }
              pop();
              props.onText(read.text);
            }}
          />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="importFile"
        title="JSON File"
        allowMultipleSelection={false}
        storeValue={false}
        info="The file is checked for size before it is read. Imports larger than 64 KiB are rejected."
        value={files}
        onChange={setFiles}
      />
    </Form>
  );
}

export function ImportProfiles(props: {
  raw: string;
  existing: readonly PasswordProfile[];
  existingMeta: ProfileMeta;
  onCommit: (plan: PlannedImport) => Promise<void>;
}) {
  const parsed = useMemo(() => parseProfileTransfer(props.raw), [props.raw]);
  const [choices, setChoices] = useState<Record<string, ImportAction>>({});
  const [names, setNames] = useState<Record<string, string>>({});
  const [ids, setIds] = useState<Record<string, string>>({});
  const [includeMetadata, setIncludeMetadata] = useState(false);
  const { push } = useNavigation();

  if (!parsed.ok) {
    return (
      <List>
        <List.EmptyView title="Import Failed" description={parsed.message} icon={Icon.ExclamationMark} />
      </List>
    );
  }

  function actionFor(profile: PasswordProfile): ImportAction {
    return choices[profile.id] ?? "skip";
  }

  function setAction(profile: PasswordProfile, action: ImportAction): void {
    setChoices((current) => ({ ...current, [profile.id]: action }));
    if ((action === "copy" || action === "rename") && !ids[profile.id]) {
      setIds((current) => ({ ...current, [profile.id]: randomUUID() }));
    }
  }

  async function commit(): Promise<void> {
    const selected: ImportChoice[] = parsed.ok
      ? parsed.document.profiles.map((profile) => ({
          id: profile.id,
          action: actionFor(profile),
          name: names[profile.id],
          newId: ids[profile.id],
        }))
      : [];
    if (selected.some((choice) => choice.action === "replace")) {
      const confirmed = await confirmAlert({
        title: "Replace Profiles",
        message: "Replace the selected saved profiles with the imported configuration?",
        primaryAction: { title: "Replace", style: Alert.ActionStyle.Destructive },
      });
      if (!confirmed) {
        return;
      }
    }
    if (!parsed.ok) {
      return;
    }
    const planned = planProfileImport({
      existing: props.existing,
      existingMeta: props.existingMeta,
      incoming: parsed.document,
      choices: selected,
      applyMetadata: includeMetadata,
    });
    if (!planned.ok) {
      await showSafeFailure(planned.message);
      return;
    }
    await props.onCommit(planned.plan);
  }

  return (
    <List searchBarPlaceholder="Search imported profiles" filtering isShowingDetail>
      <List.Section title="Import">
        {parsed.document.metadata ? (
          <List.Item
            title="Include Favorites, Pins, Defaults, and Visibility"
            subtitle={includeMetadata ? "Included" : "Not included"}
            icon={includeMetadata ? Icon.CheckCircle : Icon.Circle}
            actions={
              <ActionPanel>
                <Action
                  title={includeMetadata ? "Do Not Include Metadata" : "Include Metadata"}
                  icon={Icon.Gear}
                  onAction={() => setIncludeMetadata((value) => !value)}
                />
                <Action title="Confirm Import" icon={Icon.Check} onAction={() => void commit()} />
              </ActionPanel>
            }
            detail={
              <List.Item.Detail
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label
                      title="Metadata"
                      text={includeMetadata ? "Included after confirmation" : "Not included"}
                    />
                  </List.Item.Detail.Metadata>
                }
              />
            }
          />
        ) : null}
        {parsed.document.profiles.map((profile) => {
          const exists = props.existing.some((item) => item.id === profile.id);
          const action = actionFor(profile);
          return (
            <List.Item
              key={profile.id}
              title={profile.name}
              subtitle={profile.type}
              accessories={[{ tag: actionLabel(action) }]}
              icon={exists ? Icon.Important : Icon.Plus}
              detail={
                <List.Item.Detail
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label title="Action" text={actionLabel(action)} />
                      <List.Item.Detail.Metadata.Label title="Mode" text={profile.type} />
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  <Action title="Skip" icon={Icon.XMarkCircle} onAction={() => setAction(profile, "skip")} />
                  {exists ? null : (
                    <Action title="Import Profile" icon={Icon.Plus} onAction={() => setAction(profile, "add")} />
                  )}
                  <Action title="Import as Copy" icon={Icon.Duplicate} onAction={() => setAction(profile, "copy")} />
                  <Action
                    title="Rename"
                    icon={Icon.Text}
                    onAction={() =>
                      push(
                        <RenameImportForm
                          initialName={names[profile.id] ?? `${profile.name} Imported`}
                          onSubmit={(name) => {
                            setNames((current) => ({ ...current, [profile.id]: name }));
                            setAction(profile, "rename");
                          }}
                        />,
                      )
                    }
                  />
                  {exists && !isBuiltinProfileId(profile.id) ? (
                    <Action
                      title="Replace Existing Profile"
                      icon={Icon.Switch}
                      onAction={() => setAction(profile, "replace")}
                    />
                  ) : null}
                  <Action title="Confirm Import" icon={Icon.Check} onAction={() => void commit()} />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}

function actionLabel(action: ImportAction): string {
  if (action === "add") {
    return "Import";
  }
  if (action === "copy") {
    return "Copy";
  }
  if (action === "rename") {
    return "Rename";
  }
  if (action === "replace") {
    return "Replace";
  }
  return "Skip";
}

function RenameImportForm(props: { initialName: string; onSubmit: (name: string) => void }) {
  const { pop } = useNavigation();
  const [name, setName] = useState(props.initialName);
  const trimmed = name.trim();
  const error =
    trimmed.length === 0 || Array.from(trimmed).length > 40
      ? "Enter a profile name from 1 to 40 characters."
      : undefined;
  return (
    <Form
      enableDrafts={false}
      navigationTitle="Rename Import"
      actions={
        <ActionPanel>
          <Action
            title="Use This Name"
            icon={Icon.Check}
            onAction={() => {
              if (error) {
                return;
              }
              props.onSubmit(trimmed);
              pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        placeholder="Work Imported"
        value={name}
        error={error}
        autoFocus
        onChange={setName}
      />
    </Form>
  );
}

void IMPORT_INVALID;
