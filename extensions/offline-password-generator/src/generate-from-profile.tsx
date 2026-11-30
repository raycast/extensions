import { Action, ActionPanel, Clipboard, Color, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { useMemo, useState } from "react";
import { concealedCopyOptions } from "./lib/clipboard";
import { createDefaultConfig } from "./lib/defaults";
import { failureMessage } from "./lib/errors";
import { launchExtensionCommand } from "./launch-extension-command";
import { isQuickCommandMode } from "./lib/modes";
import { profileDescription, profileEntropyText, profileSearchText, profileSummary } from "./lib/profile-catalog";
import {
  allProfiles,
  createDefaultProfileMeta,
  profileMetaMessage,
  profileSection,
  sortProfiles,
  withDefault,
  withFavorite,
  withListSort,
  withPinned,
  type ProfileMeta,
} from "./lib/profile-meta";
import { applyProfile, duplicateProfile, isBuiltinProfileId, type PasswordProfile } from "./lib/profiles";
import { profileMutationsAllowed, profileStoreMessage, type ProfileLoadResult } from "./lib/profile-store";
import { createPasswordResult } from "./lib/password-result";
import { renderPasswordMarkdown } from "./lib/preview";
import { createRaycastProfileMetaStore, createRaycastProfileStore, createRaycastVisibilityStore } from "./lib/storage";
import { type PasswordResult, type PasswordType } from "./lib/types";
import { createDefaultVisibility, sessionVisibility, visibilityMessage } from "./lib/visibility";
import { showSafeFailure } from "./show-safe-failure";
import { type ReactElement } from "react";

type HeldPassword = { profileId: string; result: PasswordResult };

const MODE_TITLE: Record<PasswordType, string> = {
  random: "Random",
  memorable: "Memorable",
  pin: "PIN",
  pattern: "Pattern",
};

export default function Command() {
  const profileStore = useMemo(() => createRaycastProfileStore(), []);
  const metaStore = useMemo(() => createRaycastProfileMetaStore(), []);
  const visibilityStore = useMemo(() => createRaycastVisibilityStore(), []);
  const profilesQuery = usePromise(async () => profileStore.load());
  const metaQuery = usePromise(async () => metaStore.load());
  const visibilityQuery = usePromise(async () => visibilityStore.load());
  const [filter, setFilter] = useState("all");
  const [held, setHeld] = useState<HeldPassword | null>(null);
  const [sessionVisible, setSessionVisible] = useState<boolean | null>(null);

  const profileLoad: ProfileLoadResult = profilesQuery.data ?? {
    status: "missing",
    revision: { tag: "missing" },
    profiles: [],
  };
  const saved = profileLoad.status === "valid" ? profileLoad.profiles : [];
  const meta =
    metaQuery.data?.status === "valid" || metaQuery.data?.status === "missing"
      ? metaQuery.data.meta
      : createDefaultProfileMeta();
  const metaWritable = metaQuery.data?.status === "valid" || metaQuery.data?.status === "missing";
  const visibility =
    visibilityQuery.data?.status === "valid" || visibilityQuery.data?.status === "missing"
      ? visibilityQuery.data.preferences
      : createDefaultVisibility();
  const profiles = useMemo(() => allProfiles(saved), [profilesQuery.data]);
  const entropy = useMemo(() => {
    const values = new Map<string, string | null>();
    for (const profile of profiles) {
      values.set(profile.id, profileEntropyText(profile));
    }
    return values;
  }, [profiles]);
  const visibleProfiles =
    filter === "favorites" ? profiles.filter((profile) => meta.favorites.includes(profile.id)) : profiles;
  const sections = {
    pinned: sortProfiles(
      visibleProfiles.filter((profile) => profileSection(profile, meta) === "pinned"),
      meta.listSort,
    ),
    favorites: sortProfiles(
      visibleProfiles.filter((profile) => profileSection(profile, meta) === "favorites"),
      meta.listSort,
    ),
    builtin: sortProfiles(
      visibleProfiles.filter((profile) => profileSection(profile, meta) === "builtin"),
      meta.listSort,
    ),
    saved: sortProfiles(
      visibleProfiles.filter((profile) => profileSection(profile, meta) === "saved"),
      meta.listSort,
    ),
  };

  async function saveMeta(next: ProfileMeta): Promise<void> {
    if (!metaQuery.data || !metaWritable) {
      await showSafeFailure(
        profileMetaMessage(metaQuery.data?.status === "unsupported-version" ? "read-only" : "corrupt"),
      );
      return;
    }
    const savedMeta = await metaStore.save(metaQuery.data.revision, next);
    if (!savedMeta.ok) {
      await showSafeFailure(profileMetaMessage(savedMeta.reason));
    }
    await metaQuery.revalidate();
  }

  function shown(profile: PasswordProfile): boolean {
    return sessionVisibility(visibility[profile.type], sessionVisible);
  }

  function materialize(profile: PasswordProfile, forceNew: boolean): PasswordResult | null {
    if (!forceNew && held?.profileId === profile.id) {
      return held.result;
    }
    try {
      const result = createPasswordResult(applyProfile(createDefaultConfig(), profile));
      setHeld({ profileId: profile.id, result });
      return result;
    } catch {
      return null;
    }
  }

  async function copyHeld(profile: PasswordProfile, forceNew: boolean): Promise<void> {
    const result = materialize(profile, forceNew);
    if (!result) {
      await showSafeFailure(failureMessage("generate"));
      return;
    }
    try {
      await Clipboard.copy(result.password, concealedCopyOptions());
      await showToast({ style: Toast.Style.Success, title: "Password copied" });
    } catch {
      await showSafeFailure(failureMessage("copy"));
    }
  }

  async function pasteHeld(profile: PasswordProfile): Promise<void> {
    const result = materialize(profile, false);
    if (!result) {
      await showSafeFailure(failureMessage("generate"));
      return;
    }
    try {
      await Clipboard.paste(result.password);
    } catch {
      await showSafeFailure(failureMessage("paste"));
    }
  }

  function renderProfile(profile: PasswordProfile) {
    const preview = held?.profileId === profile.id ? held.result : null;
    const visible = shown(profile);
    const passwordText = preview
      ? visible
        ? preview.password
        : "•".repeat(Array.from(preview.password).length)
      : null;
    return (
      <List.Item
        key={profile.id}
        id={profile.id}
        title={profile.name}
        subtitle={MODE_TITLE[profile.type]}
        keywords={profileSearchText(profile)}
        icon={isBuiltinProfileId(profile.id) ? Icon.Layers : Icon.Person}
        accessories={accessories(profile, meta)}
        detail={
          <List.Item.Detail
            markdown={
              passwordText ? renderPasswordMarkdown(passwordText) : "Generate to preview a password from this profile."
            }
            metadata={
              <List.Item.Detail.Metadata>
                <List.Item.Detail.Metadata.Label title="Mode" text={MODE_TITLE[profile.type]} />
                <List.Item.Detail.Metadata.Label title="Configuration" text={profileSummary(profile)} />
                <List.Item.Detail.Metadata.Label title="Entropy" text={entropy.get(profile.id) ?? "Not available"} />
                <List.Item.Detail.Metadata.Label title="Description" text={profileDescription(profile)} />
                <List.Item.Detail.Metadata.Separator />
                <List.Item.Detail.Metadata.Label title="Generation" text="On this Mac" icon={Icon.Lock} />
              </List.Item.Detail.Metadata>
            }
          />
        }
        actions={
          <ActionPanel>
            <Action title="Generate and Copy" icon={Icon.Clipboard} onAction={() => void copyHeld(profile, false)} />
            <Action
              title="Generate and Paste"
              icon={Icon.TextCursor}
              shortcut={{ modifiers: ["cmd", "shift"], key: "return" }}
              onAction={() => void pasteHeld(profile)}
            />
            <Action title="Generate and Preview" icon={Icon.Eye} onAction={() => materialize(profile, false)} />
            <Action
              title="Generate Again"
              icon={Icon.RotateClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={() => void copyHeld(profile, true)}
            />
            <Action
              title="Open in Offline Password Generator"
              icon={Icon.AppWindow}
              onAction={() =>
                void launchExtensionCommand({
                  name: "generate-password",
                  context: { applyProfileId: profile.id },
                })
              }
            />
            {isBuiltinProfileId(profile.id) ? null : (
              <Action
                title="Edit Profile"
                icon={Icon.Pencil}
                onAction={() =>
                  void launchExtensionCommand({
                    name: "manage-password-profiles",
                    context: { editProfileId: profile.id },
                  })
                }
              />
            )}
            <Action title="Duplicate Profile" icon={Icon.Duplicate} onAction={() => void duplicate(profile)} />
            <Action
              title={meta.favorites.includes(profile.id) ? "Remove from Favorites" : "Mark as Favorite"}
              icon={meta.favorites.includes(profile.id) ? Icon.StarDisabled : Icon.Star}
              onAction={() => void saveMeta(withFavorite(meta, profile.id, !meta.favorites.includes(profile.id)))}
            />
            <Action
              title={meta.pinned.includes(profile.id) ? "Unpin Profile" : "Pin Profile"}
              icon={Icon.Pin}
              onAction={() => void saveMeta(withPinned(meta, profile.id, !meta.pinned.includes(profile.id)))}
            />
            {(() => {
              const mode = profile.type;
              if (!isQuickCommandMode(mode)) {
                return null;
              }
              return (
                <Action
                  title={
                    meta.defaults[mode] === profile.id
                      ? "Clear Default Profile"
                      : `Set as Default ${MODE_TITLE[mode]} Profile`
                  }
                  icon={Icon.CheckCircle}
                  onAction={() =>
                    void saveMeta(withDefault(meta, mode, meta.defaults[mode] === profile.id ? null : profile.id))
                  }
                />
              );
            })()}
            <Action
              title={visible ? "Hide Password" : "Show Password"}
              icon={visible ? Icon.EyeDisabled : Icon.Eye}
              shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
              onAction={() => setSessionVisible(!visible)}
            />
            <Action
              title="Save Visibility Default"
              icon={Icon.Gear}
              onAction={() => void saveVisibility(profile.type, visible)}
            />
            <Action
              title={meta.listSort === "name" ? "Sort by Password Type" : "Sort by Name"}
              icon={Icon.Filter}
              onAction={() => void saveMeta(withListSort(meta, meta.listSort === "name" ? "type" : "name"))}
            />
          </ActionPanel>
        }
      />
    );

    async function duplicate(source: PasswordProfile): Promise<void> {
      if (!profileMutationsAllowed(profileLoad)) {
        await showSafeFailure(
          profileStoreMessage(profileLoad.status === "unsupported-version" ? "read-only" : "corrupt"),
        );
        return;
      }
      const copy = duplicateProfile(saved, source.id, randomUUID());
      if (!copy.ok) {
        await showSafeFailure(copy.message);
        return;
      }
      const savedProfiles = await profileStore.save(profileLoad.revision, copy.profiles);
      if (!savedProfiles.ok) {
        await showSafeFailure(profileStoreMessage(savedProfiles.reason));
      }
      await profilesQuery.revalidate();
    }

    async function saveVisibility(mode: PasswordType, value: boolean): Promise<void> {
      const loaded = visibilityQuery.data;
      if (!loaded || (loaded.status !== "valid" && loaded.status !== "missing")) {
        await showSafeFailure(visibilityMessage(loaded?.status === "unsupported-version" ? "read-only" : "corrupt"));
        return;
      }
      const savedVisibility = await visibilityStore.save(loaded.revision, { ...visibility, [mode]: value });
      if (!savedVisibility.ok) {
        await showSafeFailure(visibilityMessage(savedVisibility.reason));
        return;
      }
      await visibilityQuery.revalidate();
      setSessionVisible(null);
      await showToast({ style: Toast.Style.Success, title: "Visibility default saved" });
    }
  }

  return (
    <List
      isLoading={profilesQuery.isLoading || metaQuery.isLoading}
      isShowingDetail
      filtering
      searchBarPlaceholder="Search profiles"
      searchBarAccessory={
        <List.Dropdown tooltip="Show" value={filter} onChange={setFilter}>
          <List.Dropdown.Item title="All Profiles" value="all" />
          <List.Dropdown.Item title="Favorites" value="favorites" />
        </List.Dropdown>
      }
    >
      {profileLoad.status === "corrupt" ? (
        <List.Section title="Saved Profiles">
          <List.Item title="Saved profiles are unreadable" icon={Icon.ExclamationMark} />
        </List.Section>
      ) : null}
      {profileLoad.status === "unsupported-version" ? (
        <List.Section title="Saved Profiles">
          <List.Item title="Saved profiles use an unsupported version" icon={Icon.Lock} />
        </List.Section>
      ) : null}
      <ProfileSection title="Pinned" profiles={sections.pinned} empty="No pinned profiles" render={renderProfile} />
      <ProfileSection
        title="Favorites"
        profiles={sections.favorites}
        empty="No favorite profiles"
        render={renderProfile}
      />
      <ProfileSection
        title="Built-in"
        profiles={sections.builtin}
        empty="No built-in profiles"
        render={renderProfile}
      />
      <ProfileSection
        title="Your Profiles"
        profiles={sections.saved}
        empty="No saved profiles"
        render={renderProfile}
      />
    </List>
  );
}

function ProfileSection(props: {
  title: string;
  profiles: readonly PasswordProfile[];
  empty: string;
  render: (profile: PasswordProfile) => ReactElement;
}) {
  if (props.profiles.length === 0) {
    return (
      <List.Section title={props.title}>
        <List.Item title={props.empty} icon={Icon.Circle} />
      </List.Section>
    );
  }
  return <List.Section title={props.title}>{props.profiles.map(props.render)}</List.Section>;
}

function accessories(profile: PasswordProfile, meta: ProfileMeta): List.Item.Accessory[] {
  const items: List.Item.Accessory[] = [];
  if (meta.pinned.includes(profile.id)) {
    items.push({ icon: Icon.Pin, tooltip: "Pinned" });
  }
  if (meta.favorites.includes(profile.id)) {
    items.push({ icon: Icon.Star, tooltip: "Favorite" });
  }
  if (isQuickCommandMode(profile.type) && meta.defaults[profile.type] === profile.id) {
    items.push({ tag: { value: "Default", color: Color.Green } });
  }
  return items;
}
