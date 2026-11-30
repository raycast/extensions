import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { useState } from "react";
import { createUserProfile, profileFromActiveMode, type PasswordProfile } from "./lib/profiles";
import {
  profileStoreMessage,
  type ProfileLoadResult,
  type ProfileRevision,
  type ProfileStore,
} from "./lib/profile-store";
import { type PasswordConfig } from "./lib/types";

export function SaveProfileForm(props: {
  config: PasswordConfig;
  profiles: readonly PasswordProfile[];
  revision: ProfileRevision;
  store: ProfileStore;
  onSaved: (result: ProfileLoadResult) => void;
}) {
  const { pop } = useNavigation();
  const [name, setName] = useState("");
  const trimmed = name.trim();
  const error =
    trimmed.length === 0 || Array.from(trimmed).length > 40
      ? "Enter a profile name from 1 to 40 characters."
      : undefined;

  return (
    <Form
      enableDrafts={false}
      navigationTitle="Save as Profile"
      actions={
        <ActionPanel>
          <Action
            title="Save Profile"
            icon={Icon.Check}
            onAction={() => {
              if (error) {
                return;
              }
              const profile = profileFromActiveMode(props.config, trimmed, randomUUID());
              const next = createUserProfile(props.profiles, profile);
              if (!next.ok) {
                void showToast({ style: Toast.Style.Failure, title: next.message });
                return;
              }
              void props.store.save(props.revision, next.profiles).then(async (saved) => {
                if (!saved.ok) {
                  await showToast({ style: Toast.Style.Failure, title: profileStoreMessage(saved.reason) });
                  return;
                }
                props.onSaved({ status: "valid", revision: saved.revision, profiles: saved.profiles });
                await showToast({ style: Toast.Style.Success, title: "Profile saved" });
                pop();
              });
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="profileName"
        title="Name"
        placeholder="Work"
        value={name}
        error={name.length === 0 ? undefined : error}
        info="Saves the current password type only. Generated passwords are not stored."
        autoFocus
        onChange={setName}
      />
    </Form>
  );
}
