import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Color,
  confirmAlert,
  Form,
  Icon,
  LaunchProps,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { ImportFileForm, ImportProfiles } from "./import-profiles";
import { ProfileEditor } from "./profile-editor";
import { showSafeFailure } from "./show-safe-failure";
import { readEditProfileId } from "./lib/launch-context";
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
  withoutProfileReference,
  type ProfileMeta,
} from "./lib/profile-meta";
import {
  createBlankProfile,
  createUserProfile,
  deleteProfileIfConfirmed,
  duplicateProfile,
  isBuiltinProfileId,
  renameProfile,
  updateProfile,
  type PasswordProfile,
} from "./lib/profiles";
import { profileMutationsAllowed, profileStoreMessage, type ProfileLoadResult } from "./lib/profile-store";
import { isQuickCommandMode } from "./lib/modes";
import {
  commitImportPlan,
  PARTIAL_IMPORT_MESSAGE,
  serializeProfileTransfer,
  type PlannedImport,
} from "./lib/profile-transfer";
import { createRaycastProfileMetaStore, createRaycastProfileStore, createRaycastVisibilityStore } from "./lib/storage";
import { type PasswordType } from "./lib/types";
import { createDefaultVisibility } from "./lib/visibility";

const MODE_TITLE: Record<PasswordType, string> = {
  random: "Random",
  memorable: "Memorable",
  pin: "PIN",
  pattern: "Pattern",
};

function emptyLoad(): ProfileLoadResult {
  return { status: "missing", revision: { tag: "missing" }, profiles: [] };
}

export default function Command(props: LaunchProps) {
  const { push, pop } = useNavigation();
  const profileStore = useRef(createRaycastProfileStore());
  const metaStore = useRef(createRaycastProfileMetaStore());
  const visibilityStore = useRef(createRaycastVisibilityStore());
  const profilesQuery = usePromise(async () => profileStore.current.load());
  const metaQuery = usePromise(async () => metaStore.current.load());
  const visibilityQuery = usePromise(async () => visibilityStore.current.load());
  const [filter, setFilter] = useState("all");
  const openedEdit = useRef(false);
  const load = profilesQuery.data ?? emptyLoad();
  const mutable = profileMutationsAllowed(load);
  const saved = load.status === "valid" ? load.profiles : [];
  const meta =
    metaQuery.data?.status === "valid" || metaQuery.data?.status === "missing"
      ? metaQuery.data.meta
      : createDefaultProfileMeta();
  const metaWritable = metaQuery.data?.status === "valid" || metaQuery.data?.status === "missing";
  const visibility =
    visibilityQuery.data?.status === "valid" || visibilityQuery.data?.status === "missing"
      ? visibilityQuery.data.preferences
      : createDefaultVisibility();

  async function persistProfiles(profiles: readonly PasswordProfile[]): Promise<boolean> {
    if (!mutable) {
      await showSafeFailure(profileStoreMessage(load.status === "unsupported-version" ? "read-only" : "corrupt"));
      return false;
    }
    const savedResult = await profileStore.current.save(load.revision, profiles);
    if (!savedResult.ok) {
      await showSafeFailure(profileStoreMessage(savedResult.reason));
      await profilesQuery.revalidate();
      return false;
    }
    await profilesQuery.revalidate();
    return true;
  }

  async function persistMeta(next: ProfileMeta): Promise<boolean> {
    if (!metaQuery.data || !metaWritable) {
      await showSafeFailure(
        profileMetaMessage(metaQuery.data?.status === "unsupported-version" ? "read-only" : "corrupt"),
      );
      return false;
    }
    const savedResult = await metaStore.current.save(metaQuery.data.revision, next);
    if (!savedResult.ok) {
      await showSafeFailure(profileMetaMessage(savedResult.reason));
      await metaQuery.revalidate();
      return false;
    }
    await metaQuery.revalidate();
    return true;
  }

  function create(type: PasswordType): void {
    const id = randomUUID();
    push(
      <ProfileEditor
        profile={createBlankProfile(type, "", id)}
        onSubmit={async (next) => {
          const created = createUserProfile(saved, next);
          if (!created.ok) {
            await showSafeFailure(created.message);
            return false;
          }
          return persistProfiles(created.profiles);
        }}
      />,
    );
  }

  function edit(profile: PasswordProfile): void {
    push(
      <ProfileEditor
        profile={profile}
        onSubmit={async (next) => {
          const updated = updateProfile(saved, next);
          if (!updated.ok) {
            await showSafeFailure(updated.message);
            return false;
          }
          const savedProfiles = await persistProfiles(updated.profiles);
          if (!savedProfiles) {
            return false;
          }
          if (next.type !== profile.type) {
            await persistMeta(clearModeIfChanged(meta, profile, next));
          }
          return true;
        }}
      />,
    );
  }

  useEffect(() => {
    if (openedEdit.current || profilesQuery.isLoading) {
      return;
    }
    const editId = readEditProfileId(props.launchContext);
    if (!editId || isBuiltinProfileId(editId)) {
      return;
    }
    const profile = saved.find((item) => item.id === editId);
    if (!profile) {
      return;
    }
    openedEdit.current = true;
    edit(profile);
  }, [profilesQuery.isLoading, profilesQuery.data, props.launchContext, saved, edit]);

  const profiles = allProfiles(saved).filter((profile) => filter === "all" || meta.favorites.includes(profile.id));
  const sections = {
    pinned: sortProfiles(
      profiles.filter((profile) => profileSection(profile, meta) === "pinned"),
      meta.listSort,
    ),
    favorites: sortProfiles(
      profiles.filter((profile) => profileSection(profile, meta) === "favorites"),
      meta.listSort,
    ),
    builtin: sortProfiles(
      profiles.filter((profile) => profileSection(profile, meta) === "builtin"),
      meta.listSort,
    ),
    saved: sortProfiles(
      profiles.filter((profile) => profileSection(profile, meta) === "saved"),
      meta.listSort,
    ),
  };

  async function exportProfiles(selected: readonly PasswordProfile[], includeMetadata: boolean): Promise<void> {
    const userProfiles = selected.filter((profile) => !isBuiltinProfileId(profile.id));
    const result = serializeProfileTransfer(userProfiles, includeMetadata ? { meta, visibility } : null);
    if (!result.ok) {
      await showSafeFailure(result.message);
      return;
    }
    await Clipboard.copy(result.text);
    await showToast({ style: Toast.Style.Success, title: "Profile configuration copied" });
  }

  async function commitImport(plan: PlannedImport): Promise<void> {
    const result = await commitImportPlan({
      saveProfiles: async () => {
        const savedProfiles = await profileStore.current.save(load.revision, plan.profiles);
        return savedProfiles.ok ? { ok: true } : { ok: false, message: profileStoreMessage(savedProfiles.reason) };
      },
      saveMetadata:
        plan.meta || plan.visibility
          ? async () => {
              if (plan.meta) {
                if (!metaQuery.data || !metaWritable) {
                  return { ok: false };
                }
                const savedMeta = await metaStore.current.save(metaQuery.data.revision, plan.meta);
                if (!savedMeta.ok) {
                  return { ok: false };
                }
              }
              if (plan.visibility) {
                const loaded = visibilityQuery.data;
                if (!loaded || (loaded.status !== "valid" && loaded.status !== "missing")) {
                  return { ok: false };
                }
                const savedVisibility = await visibilityStore.current.save(loaded.revision, plan.visibility);
                if (!savedVisibility.ok) {
                  return { ok: false };
                }
              }
              return { ok: true };
            }
          : null,
    });
    await profilesQuery.revalidate();
    await metaQuery.revalidate();
    await visibilityQuery.revalidate();
    if (!result.ok) {
      await showSafeFailure(result.phase === "partial" ? PARTIAL_IMPORT_MESSAGE : result.message);
      return;
    }
    await showToast({ style: Toast.Style.Success, title: "Profiles imported" });
    pop();
  }

  function profileActions(profile: PasswordProfile, primary: "edit" | "duplicate") {
    const favorite = meta.favorites.includes(profile.id);
    const pinned = meta.pinned.includes(profile.id);
    const quickMode = isQuickCommandMode(profile.type) ? profile.type : null;
    const isDefault = quickMode !== null && meta.defaults[quickMode] === profile.id;
    return (
      <ActionPanel>
        {primary === "edit" ? <Action title="Edit Profile" icon={Icon.Pencil} onAction={() => edit(profile)} /> : null}
        {mutable ? (
          <Action
            title="Duplicate Profile"
            icon={Icon.Duplicate}
            onAction={() => {
              const copy = duplicateProfile(saved, profile.id, randomUUID());
              if (!copy.ok) {
                void showSafeFailure(copy.message);
                return;
              }
              void persistProfiles(copy.profiles);
            }}
          />
        ) : (
          <Action title="Profiles Can't Be Changed" icon={Icon.Lock} />
        )}
        <Action
          title={favorite ? "Remove from Favorites" : "Mark as Favorite"}
          icon={favorite ? Icon.StarDisabled : Icon.Star}
          onAction={() => void persistMeta(withFavorite(meta, profile.id, !favorite))}
        />
        <Action
          title={pinned ? "Unpin Profile" : "Pin Profile"}
          icon={Icon.Pin}
          onAction={() => void persistMeta(withPinned(meta, profile.id, !pinned))}
        />
        {quickMode ? (
          <Action
            title={isDefault ? "Clear Default Profile" : `Set as Default ${MODE_TITLE[quickMode]} Profile`}
            icon={Icon.CheckCircle}
            onAction={() => void persistMeta(withDefault(meta, quickMode, isDefault ? null : profile.id))}
          />
        ) : null}
        {isBuiltinProfileId(profile.id) ? null : (
          <Action title="Export Profile" icon={Icon.Upload} onAction={() => void exportProfiles([profile], false)} />
        )}
        {mutable ? <CreateAction onCreate={create} /> : null}
        {primary === "edit" ? (
          <>
            <Action
              title="Rename Profile"
              icon={Icon.Text}
              onAction={() =>
                push(
                  <RenameProfileForm
                    initialName={profile.name}
                    onSubmit={async (name) => {
                      const renamed = renameProfile(saved, profile.id, name);
                      if (!renamed.ok) {
                        await showSafeFailure(renamed.message);
                        return false;
                      }
                      return persistProfiles(renamed.profiles);
                    }}
                  />,
                )
              }
            />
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
                  const deleted = await persistProfiles(next.profiles);
                  if (deleted) {
                    const metaSaved = await persistMeta(withoutProfileReference(meta, profile.id));
                    if (!metaSaved) {
                      await showSafeFailure("The profile was deleted. Its favorite or default could not be updated.");
                    }
                  }
                })();
              }}
            />
          </>
        ) : null}
        <ImportExportActions
          onImportClipboard={() => {
            void Clipboard.readText().then((text) => {
              if (!text) {
                void showSafeFailure("This import could not be read.");
                return;
              }
              push(<ImportProfiles raw={text} existing={saved} existingMeta={meta} onCommit={commitImport} />);
            });
          }}
          onImportFile={() =>
            push(
              <ImportFileForm
                onText={(text) =>
                  push(<ImportProfiles raw={text} existing={saved} existingMeta={meta} onCommit={commitImport} />)
                }
              />,
            )
          }
          onExportAll={(includeMetadata) => void exportProfiles(saved, includeMetadata)}
          onSort={() => void persistMeta(withListSort(meta, meta.listSort === "name" ? "type" : "name"))}
          sortTitle={meta.listSort === "name" ? "Sort by Password Type" : "Sort by Name"}
        />
      </ActionPanel>
    );
  }

  return (
    <List
      isLoading={profilesQuery.isLoading || metaQuery.isLoading}
      searchBarPlaceholder="Search profiles"
      filtering
      searchBarAccessory={
        <List.Dropdown tooltip="Show" value={filter} onChange={setFilter}>
          <List.Dropdown.Item title="All Profiles" value="all" />
          <List.Dropdown.Item title="Favorites" value="favorites" />
        </List.Dropdown>
      }
    >
      <List.Section title="Defaults">
        {(["random", "memorable", "pin"] as const).map((mode) => {
          const id = meta.defaults[mode];
          const profile = id ? allProfiles(saved).find((item) => item.id === id && item.type === mode) : null;
          return (
            <List.Item
              key={mode}
              title={`${MODE_TITLE[mode]} Default`}
              subtitle={profile?.name ?? "Saved settings"}
              icon={Icon.CheckCircle}
              actions={
                <ActionPanel>
                  {profile ? (
                    <Action
                      title="Clear Default Profile"
                      icon={Icon.XMarkCircle}
                      onAction={() => void persistMeta(withDefault(meta, mode, null))}
                    />
                  ) : (
                    <Action title="No Default Profile" icon={Icon.Circle} />
                  )}
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
      {metaQuery.data?.status === "corrupt" ? (
        <List.Section title="Preferences">
          <List.Item
            title="Profile preferences are unreadable"
            subtitle="Reset only after confirmation"
            icon={Icon.ExclamationMark}
            actions={
              <ActionPanel>
                <Action
                  title="Reset Profile Preferences"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={() => {
                    void (async () => {
                      const confirmed = await confirmAlert({
                        title: "Reset Profile Preferences",
                        message:
                          "Reset favorites, pins, and default profiles? Saved profile configurations stay unchanged.",
                        primaryAction: { title: "Reset Preferences", style: Alert.ActionStyle.Destructive },
                      });
                      if (!metaQuery.data) {
                        return;
                      }
                      const reset = await metaStore.current.resetCorrupt(metaQuery.data.revision, confirmed);
                      if (!reset.ok && reset.reason !== "confirmation-required") {
                        await showSafeFailure(profileMetaMessage(reset.reason));
                        return;
                      }
                      await metaQuery.revalidate();
                    })();
                  }}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}
      {metaQuery.data?.status === "unsupported-version" ? (
        <List.Section title="Preferences">
          <List.Item title="Profile preferences use an unsupported version" icon={Icon.Lock} />
        </List.Section>
      ) : null}
      <ManagedSection
        title="Pinned"
        profiles={sections.pinned}
        empty="No pinned profiles"
        actions={profileActions}
        builtin={false}
        meta={meta}
      />
      <ManagedSection
        title="Favorites"
        profiles={sections.favorites}
        empty="No favorite profiles"
        actions={profileActions}
        builtin={false}
        meta={meta}
      />
      <ManagedSection
        title="Built-in"
        profiles={sections.builtin}
        empty="No built-in profiles"
        actions={profileActions}
        builtin
        meta={meta}
      />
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
                      const reset = await profileStore.current.resetCorrupt(load.revision, confirmed);
                      if (!reset.ok) {
                        if (reset.reason !== "confirmation-required") {
                          await showSafeFailure(profileStoreMessage(reset.reason));
                        }
                        return;
                      }
                      await profilesQuery.revalidate();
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
          />
        ) : null}
        {sections.saved.length === 0 && mutable ? (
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
        {sections.saved.map((profile) => (
          <List.Item
            key={profile.id}
            title={profile.name}
            subtitle={MODE_TITLE[profile.type]}
            keywords={[profile.name, profile.type]}
            icon={Icon.Person}
            accessories={accessories(profile, meta)}
            actions={profileActions(profile, "edit")}
          />
        ))}
      </List.Section>
    </List>
  );
}

function clearModeIfChanged(meta: ProfileMeta, previous: PasswordProfile, next: PasswordProfile): ProfileMeta {
  if (previous.type === next.type) {
    return meta;
  }
  return withoutProfileReference(meta, previous.id);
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
  if (isBuiltinProfileId(profile.id)) {
    items.push({ tag: "Built-in" });
  }
  return items;
}

function ManagedSection(props: {
  title: string;
  profiles: readonly PasswordProfile[];
  empty: string;
  builtin: boolean;
  meta: ProfileMeta;
  actions: (profile: PasswordProfile, primary: "edit" | "duplicate") => ReactElement;
}) {
  return (
    <List.Section title={props.title}>
      {props.profiles.length === 0 ? <List.Item title={props.empty} icon={Icon.Circle} /> : null}
      {props.profiles.map((profile) => (
        <List.Item
          key={profile.id}
          title={profile.name}
          subtitle={MODE_TITLE[profile.type]}
          keywords={[profile.name, profile.type]}
          icon={props.builtin || isBuiltinProfileId(profile.id) ? Icon.Layers : Icon.Person}
          accessories={accessories(profile, props.meta)}
          actions={props.actions(profile, props.builtin || isBuiltinProfileId(profile.id) ? "duplicate" : "edit")}
        />
      ))}
    </List.Section>
  );
}

function ImportExportActions(props: {
  onImportClipboard: () => void;
  onImportFile: () => void;
  onExportAll: (includeMetadata: boolean) => void;
  onSort: () => void;
  sortTitle: string;
}) {
  return (
    <>
      <Action title="Import from Clipboard" icon={Icon.Clipboard} onAction={props.onImportClipboard} />
      <Action title="Import from File" icon={Icon.Document} onAction={props.onImportFile} />
      <Action title="Export All Profiles" icon={Icon.Upload} onAction={() => props.onExportAll(false)} />
      <Action title="Export All Profiles with Metadata" icon={Icon.Upload} onAction={() => props.onExportAll(true)} />
      <Action title={props.sortTitle} icon={Icon.Filter} onAction={props.onSort} />
    </>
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

function RenameProfileForm(props: { initialName: string; onSubmit: (name: string) => Promise<boolean> }) {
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
              void props.onSubmit(trimmed).then((saved) => {
                if (saved) {
                  pop();
                }
              });
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        placeholder="Work"
        value={name}
        error={name.length === 0 ? undefined : error}
        autoFocus
        onChange={setName}
      />
    </Form>
  );
}
