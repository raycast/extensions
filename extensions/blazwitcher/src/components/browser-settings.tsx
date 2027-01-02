import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { browserDefinition, browserIds } from "../browser/registry";
import { discoverProfiles } from "../browser/profiles";
import type { BrowserId, BrowserSelection, Profile } from "../types";

function ProfilePicker({
  id,
  selected,
  onChange,
}: {
  id: BrowserId;
  selected: string[];
  onChange: (value: string[]) => void;
}) {
  const [profiles, setProfiles] = useState<Profile[]>();
  useEffect(() => {
    let live = true;
    void discoverProfiles(browserDefinition(id).root).then(
      (result) => {
        if (live) setProfiles(result.profiles);
      },
      () => {
        if (live) setProfiles([]);
      },
    );
    return () => {
      live = false;
    };
  }, [id]);
  const available = new Set(profiles?.map((p) => p.id));
  return (
    <Form.TagPicker
      id={id + "Profiles"}
      title="Profiles"
      placeholder={profiles ? "Choose profiles…" : "Loading profiles…"}
      value={selected}
      onChange={onChange}
      error={
        profiles?.length === 0
          ? "No profiles found. Check file access or open the browser first."
          : undefined
      }
    >
      {profiles?.map((profile) => (
        <Form.TagPicker.Item
          key={profile.id}
          value={profile.id}
          title={
            profile.name === profile.id
              ? profile.id
              : profile.name + " · " + profile.id
          }
          icon={Icon.Person}
        />
      ))}
      {selected
        .filter((item) => !available.has(item))
        .map((item) => (
          <Form.TagPicker.Item
            key={item}
            value={item}
            title={profiles ? item + " (unavailable)" : item}
            icon={Icon.Warning}
          />
        ))}
    </Form.TagPicker>
  );
}

export function BrowserSettings({
  selection,
  onSave,
  recovery = false,
}: {
  selection?: BrowserSelection;
  onSave: (value: BrowserSelection) => Promise<void>;
  recovery?: boolean;
}) {
  const { pop } = useNavigation();
  const [draft, setDraft] = useState<BrowserSelection>(
    selection ?? { chrome: "recent" },
  );
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const save = async () => {
    if (savingRef.current) return;
    if (!browserIds.some((id) => draft[id]))
      return setError("Choose at least one browser.");
    if (
      Object.values(draft).some(
        (value) => Array.isArray(value) && !value.length,
      )
    )
      return setError("Select at least one profile for each enabled browser.");
    savingRef.current = true;
    setSaving(true);
    try {
      await onSave(draft);
      if (!recovery) pop();
    } catch {
      savingRef.current = false;
      setError("Could not save browser settings. Try again.");
      setSaving(false);
    }
  };
  return (
    <Form
      navigationTitle="Browsers and Profiles"
      isLoading={saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Browser Settings"
            icon={Icon.Checkmark}
            onSubmit={save}
          />
        </ActionPanel>
      }
    >
      {recovery && (
        <Form.Description
          title="Settings Unavailable"
          text="Check your browser choices and save to resume searching."
        />
      )}
      <Form.Description text="Profiles filter bookmarks and history. Chrome tabs follow your selection when their profile is known. All accessible ego lite tabs and Spaces are included." />
      {browserIds.map((id) => {
        const choice = draft[id];
        const change = (next: BrowserSelection[BrowserId]) => {
          if (savingRef.current) return;
          setError(undefined);
          setDraft((previous) => ({ ...previous, [id]: next }));
        };
        return (
          <BrowserChoice key={id} id={id} choice={choice} change={change} />
        );
      })}
      {draft.egolite && (
        <Form.Description
          title="ego lite Spaces"
          text="Search Space names and recent titles with the optional ego-browser CLI. Search ego lite Spaces has a configurable shortcut in Shortcut Settings. To choose a Space in ego lite, show it and press ⌥S. Only live tabs can be focused directly."
        />
      )}
      {error && <Form.Description title="Check Your Selection" text={error} />}
    </Form>
  );
}

function BrowserChoice({
  id,
  choice,
  change,
}: {
  id: BrowserId;
  choice: BrowserSelection[BrowserId];
  change: (next: BrowserSelection[BrowserId]) => void;
}) {
  const mode = Array.isArray(choice) ? "custom" : (choice ?? "off");
  return (
    <>
      <Form.Dropdown
        id={id}
        title={browserDefinition(id).name}
        value={mode}
        onChange={(value) => {
          if (value === mode) return;
          change(
            value === "custom"
              ? []
              : value === "all" || value === "recent"
                ? value
                : undefined,
          );
        }}
      >
        <Form.Dropdown.Item value="off" title="Off" />
        <Form.Dropdown.Item value="recent" title="Most Recent Profile" />
        <Form.Dropdown.Item value="all" title="All Profiles" />
        <Form.Dropdown.Item value="custom" title="Selected Profiles" />
      </Form.Dropdown>
      {Array.isArray(choice) && (
        <ProfilePicker id={id} selected={choice} onChange={change} />
      )}
    </>
  );
}
