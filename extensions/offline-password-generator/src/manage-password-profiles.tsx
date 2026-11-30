import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { randomUUID } from "node:crypto";
import { useEffect, useRef, useState } from "react";
import { ProfileEditor } from "./profile-editor";
import {
  builtinProfiles,
  createBlankProfile,
  createUserProfile,
  deleteProfileIfConfirmed,
  duplicateProfile,
  renameProfile,
  updateProfile,
  type PasswordProfile,
} from "./lib/profiles";
import { profileMutationsAllowed, profileStoreMessage, type ProfileLoadResult } from "./lib/profile-store";
import { createRaycastProfileStore } from "./lib/storage";
import { type PasswordType } from "./lib/types";

function emptyLoad(): ProfileLoadResult {
  return { status: "missing", revision: { tag: "missing" }, profiles: [] };
}

export default function Command() {
  const { push } = useNavigation();
  const store = useRef(createRaycastProfileStore());
  const [load, setLoad] = useState<ProfileLoadResult>(emptyLoad());
  const [loading, setLoading] = useState(true);
  const mutable = profileMutationsAllowed(load);
  const saved = load.status === "valid" ? load.profiles : [];

  useEffect(() => {
    let active = true;
    void store.current.load().then((result) => {
      if (!active) {
        return;
      }
      setLoad(result);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  async function persist(profiles: readonly PasswordProfile[]): Promise<void> {
    if (!mutable) {
      await showToast({
        style: Toast.Style.Failure,
        title: profileStoreMessage(load.status === "unsupported-version" ? "read-only" : "corrupt"),
      });
      return;
    }
    const savedResult = await store.current.save(load.revision, profiles);
    if (!savedResult.ok) {
      await showToast({ style: Toast.Style.Failure, title: profileStoreMessage(savedResult.reason) });
      setLoad(await store.current.load());
      return;
    }
    setLoad({ status: "valid", revision: savedResult.revision, profiles: savedResult.profiles });
  }

  function create(type: PasswordType): void {
    const id = randomUUID();
    push(
      <ProfileEditor
        profile={createBlankProfile(type, "", id)}
        onSubmit={(next) => {
          const created = createUserProfile(saved, next);
          if (!created.ok) {
            void showToast({ style: Toast.Style.Failure, title: created.message });
            return;
          }
          void persist(created.profiles);
        }}
      />,
    );
  }

  function edit(profile: PasswordProfile): void {
    push(
      <ProfileEditor
        profile={profile}
        onSubmit={(next) => {
          const updated = updateProfile(saved, next);
          if (!updated.ok) {
            void showToast({ style: Toast.Style.Failure, title: updated.message });
            return;
          }
          void persist(updated.profiles);
        }}
      />,
    );
  }

  return (
    <List isLoading={loading} searchBarPlaceholder="Search profiles" filtering>
      <List.Section title="Built-in">
        {builtinProfiles().map((profile) => (
          <List.Item
            key={profile.id}
            title={profile.name}
            subtitle={profile.type}
            icon={Icon.Layers}
            accessories={[{ text: "Built-in" }]}
            actions={
              <ActionPanel>
                {mutable ? (
                  <Action
                    title="Duplicate Profile"
                    icon={Icon.Duplicate}
                    onAction={() => {
                      const copy = duplicateProfile(saved, profile.id, randomUUID());
                      if (!copy.ok) {
                        void showToast({ style: Toast.Style.Failure, title: copy.message });
                        return;
                      }
                      void persist(copy.profiles);
                    }}
                  />
                ) : (
                  <Action title="Profiles Can't Be Changed" icon={Icon.Lock} />
                )}
                {mutable ? <CreateAction onCreate={create} /> : null}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Your Profiles">
        {load.status === "corrupt" ? (
          <List.Item
            title="Saved profiles are unreadable"
            subtitle="Reset only after confirmation"
            icon={Icon.ExclamationMark}
            actions={
              <ActionPanel>
                <Action
                  title="Reset Saved Profiles"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={() => {
                    void (async () => {
                      const confirmed = await confirmAlert({
                        title: "Reset Saved Profiles",
                        message:
                          "Saved profiles are unreadable. Reset them to an empty list? Built-in profiles stay available.",
                        primaryAction: { title: "Reset Profiles", style: Alert.ActionStyle.Destructive },
                      });
                      const reset = await store.current.resetCorrupt(load.revision, confirmed);
                      if (!reset.ok) {
                        if (reset.reason !== "confirmation-required") {
                          await showToast({ style: Toast.Style.Failure, title: profileStoreMessage(reset.reason) });
                        }
                        return;
                      }
                      setLoad({ status: "valid", revision: reset.revision, profiles: [] });
                    })();
                  }}
                />
              </ActionPanel>
            }
          />
        ) : null}
        {load.status === "unsupported-version" ? (
          <List.Item
            title="Saved profiles use an unsupported version"
            subtitle="This version is read-only"
            icon={Icon.Lock}
            actions={
              <ActionPanel>
                <Action title="Profiles Can't Be Changed" icon={Icon.Lock} />
              </ActionPanel>
            }
          />
        ) : null}
        {saved.length === 0 && mutable ? (
          <List.Item
            title="No saved profiles"
            icon={Icon.Plus}
            actions={
              <ActionPanel>
                <CreateAction onCreate={create} />
              </ActionPanel>
            }
          />
        ) : null}
        {saved.map((profile) => (
          <List.Item
            key={profile.id}
            title={profile.name}
            subtitle={profile.type}
            icon={Icon.Person}
            actions={
              <ActionPanel>
                <Action title="Edit Profile" icon={Icon.Pencil} onAction={() => edit(profile)} />
                <Action
                  title="Rename Profile"
                  icon={Icon.Text}
                  onAction={() =>
                    push(
                      <RenameProfileForm
                        initialName={profile.name}
                        onSubmit={(name) => {
                          const renamed = renameProfile(saved, profile.id, name);
                          if (!renamed.ok) {
                            void showToast({ style: Toast.Style.Failure, title: renamed.message });
                            return;
                          }
                          void persist(renamed.profiles);
                        }}
                      />,
                    )
                  }
                />
                <Action
                  title="Duplicate Profile"
                  icon={Icon.Duplicate}
                  onAction={() => {
                    const copy = duplicateProfile(saved, profile.id, randomUUID());
                    if (!copy.ok) {
                      void showToast({ style: Toast.Style.Failure, title: copy.message });
                      return;
                    }
                    void persist(copy.profiles);
                  }}
                />
                <CreateAction onCreate={create} />
                <Action
                  title="Delete Profile"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={() => {
                    void (async () => {
                      const confirmed = await confirmAlert({
                        title: "Delete Profile",
                        message: `Delete ${profile.name}?`,
                        primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
                      });
                      const next = deleteProfileIfConfirmed(saved, profile.id, confirmed);
                      if (!next.ok) {
                        return;
                      }
                      await persist(next.profiles);
                    })();
                  }}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

function CreateAction(props: { onCreate: (type: PasswordType) => void }) {
  return (
    <ActionPanel.Submenu title="New Profile" icon={Icon.Plus}>
      <Action title="Random" icon={Icon.Shuffle} onAction={() => props.onCreate("random")} />
      <Action title="Memorable" icon={Icon.QuotationMarks} onAction={() => props.onCreate("memorable")} />
      <Action title="PIN" icon={Icon.Hashtag} onAction={() => props.onCreate("pin")} />
    </ActionPanel.Submenu>
  );
}

function RenameProfileForm(props: { initialName: string; onSubmit: (name: string) => void }) {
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
      navigationTitle="Rename Profile"
      actions={
        <ActionPanel>
          <Action
            title="Rename Profile"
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
        value={name}
        error={name.length === 0 ? undefined : error}
        autoFocus
        onChange={setName}
      />
    </Form>
  );
}
