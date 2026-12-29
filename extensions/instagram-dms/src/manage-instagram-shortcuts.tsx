import {
  Action,
  ActionPanel,
  Alert,
  closeMainWindow,
  confirmAlert,
  Form,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import {
  Binding,
  BindingKind,
  bindingSearchHaystack,
  bindingToLaunchTarget,
  nicknameMaxLength,
  normalizeNickname,
  readBindings,
  removeBinding,
  setBindingPinned,
  tagMaxLength,
  upsertBinding,
} from "./bindings";
import { openInstagramLink, openLaunchTarget } from "./browser";
import {
  addFavorite,
  aliasMaxLength,
  clearRecents,
  contactSearchHaystack,
  Favorite,
  readContacts,
  Recent,
  removeFavorite,
  removeRecent,
  setFavoritePinned,
  updateFavorite,
} from "./contacts";
import {
  dmUrl,
  exploreUrl,
  inboxUrl,
  normalizeThreadId,
  normalizeUsername,
  profileUrl,
  reelsUrl,
  threadHint,
  threadUrl,
  usernameHint,
} from "./instagram";

const searchPlaceholder = "Search nicknames, users, groups, tags…";

export default function Command() {
  const { browser } = getPreferenceValues<Preferences>();
  const bindingsState = usePromise(readBindings);
  const contactsState = usePromise(readContacts);

  const bindings = bindingsState.data ?? [];
  const favorites = contactsState.data?.favorites ?? [];
  const recents = contactsState.data?.recents ?? [];
  const isLoading = bindingsState.isLoading || contactsState.isLoading;
  const error = bindingsState.error ?? contactsState.error;
  const hasItems =
    bindings.length > 0 || favorites.length > 0 || recents.length > 0;

  async function revalidate() {
    await Promise.all([bindingsState.revalidate(), contactsState.revalidate()]);
  }

  async function runUpdate(
    update: () => Promise<void>,
    failureTitle: string,
  ): Promise<boolean> {
    try {
      await update();
    } catch (caught) {
      await showFailureToast(caught, { title: failureTitle });
      return false;
    }
    await revalidate();
    return true;
  }

  const addNicknameAction = (
    <Action.Push
      title="Add Nickname"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<BindingForm mode="add" onSave={revalidate} />}
    />
  );

  function openQuickLink(url: string) {
    return async () => {
      if (await openInstagramLink(url)) await closeMainWindow();
    };
  }

  async function confirmClearRecents() {
    const confirmed = await confirmAlert({
      title: "Clear Recents?",
      message: "Remove every recent chat opened through this extension.",
      primaryAction: {
        title: "Clear Recents",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;
    await runUpdate(clearRecents, "Could Not Clear Recents");
  }

  function bindingActions(binding: Binding) {
    return (
      <ActionPanel>
        <ActionPanel.Section>
          <Action
            title="Open Chat"
            icon={Icon.Message}
            onAction={async () => {
              if (await openLaunchTarget(bindingToLaunchTarget(binding))) {
                await revalidate();
                await closeMainWindow();
              }
            }}
          />
          {binding.kind === "user" && (
            <Action.Open
              title="Open Profile"
              icon={Icon.Person}
              target={profileUrl(binding.target)}
              application={browser}
              shortcut={Keyboard.Shortcut.Common.Open}
            />
          )}
          <Action.CopyToClipboard
            title="Copy Chat Link"
            icon={Icon.Clipboard}
            content={
              binding.kind === "user"
                ? dmUrl(binding.target)
                : threadUrl(binding.target)
            }
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          <Action.CopyToClipboard
            title="Copy Nickname"
            icon={Icon.Clipboard}
            content={binding.nickname}
            shortcut={Keyboard.Shortcut.Common.CopyName}
          />
        </ActionPanel.Section>
        <ActionPanel.Section>
          <Action.Push
            title="Edit Nickname"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.Edit}
            target={
              <BindingForm mode="edit" initial={binding} onSave={revalidate} />
            }
          />
          <Action
            title={binding.pinned ? "Unpin Nickname" : "Pin Nickname"}
            icon={binding.pinned ? Icon.PinDisabled : Icon.Pin}
            shortcut={Keyboard.Shortcut.Common.Pin}
            onAction={() =>
              runUpdate(
                () => setBindingPinned(binding.nickname, !binding.pinned),
                "Could Not Update Nickname",
              )
            }
          />
          <Action
            title="Remove Nickname"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={() =>
              runUpdate(
                () => removeBinding(binding.nickname),
                "Could Not Remove Nickname",
              )
            }
          />
          {addNicknameAction}
          {recents.length > 0 && (
            <Action
              title="Clear Recents"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.RemoveAll}
              onAction={confirmClearRecents}
            />
          )}
        </ActionPanel.Section>
      </ActionPanel>
    );
  }

  function favoriteActions(favorite: Favorite) {
    return (
      <ActionPanel>
        <ActionPanel.Section>
          <Action
            title="Open DM"
            icon={Icon.Message}
            onAction={async () => {
              if (
                await openLaunchTarget({
                  kind: "user",
                  username: favorite.username,
                  url: dmUrl(favorite.username),
                })
              ) {
                await revalidate();
                await closeMainWindow();
              }
            }}
          />
          <Action.Open
            title="Open Profile"
            icon={Icon.Person}
            target={profileUrl(favorite.username)}
            application={browser}
            shortcut={Keyboard.Shortcut.Common.Open}
          />
          <Action.CopyToClipboard
            title="Copy DM Link"
            icon={Icon.Clipboard}
            content={dmUrl(favorite.username)}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        </ActionPanel.Section>
        <ActionPanel.Section>
          <Action.Push
            title="Save as Nickname"
            icon={Icon.Hashtag}
            shortcut={Keyboard.Shortcut.Common.Save}
            target={
              <BindingForm
                mode="add"
                seed={{
                  kind: "user",
                  target: favorite.username,
                  nickname: favorite.alias ?? favorite.username,
                  tag: favorite.tag,
                }}
                onSave={revalidate}
              />
            }
          />
          <Action.Push
            title="Edit Favorite"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.Edit}
            target={<FavoriteForm favorite={favorite} onSave={revalidate} />}
          />
          <Action
            title={favorite.pinned ? "Unpin Favorite" : "Pin Favorite"}
            icon={favorite.pinned ? Icon.PinDisabled : Icon.Pin}
            shortcut={Keyboard.Shortcut.Common.Pin}
            onAction={() =>
              runUpdate(
                () => setFavoritePinned(favorite.username, !favorite.pinned),
                "Could Not Update Favorite",
              )
            }
          />
          <Action
            title="Remove Favorite"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={() =>
              runUpdate(
                () => removeFavorite(favorite.username),
                "Could Not Remove Favorite",
              )
            }
          />
          {addNicknameAction}
        </ActionPanel.Section>
      </ActionPanel>
    );
  }

  function recentActions(recent: Recent) {
    const isUser = recent.kind === "user";
    return (
      <ActionPanel>
        <ActionPanel.Section>
          <Action
            title="Open Chat"
            icon={Icon.Message}
            onAction={async () => {
              const target = isUser
                ? {
                    kind: "user" as const,
                    username: recent.target,
                    url: dmUrl(recent.target),
                  }
                : {
                    kind: "group" as const,
                    threadId: recent.target,
                    url: threadUrl(recent.target),
                  };
              if (await openLaunchTarget(target)) {
                await revalidate();
                await closeMainWindow();
              }
            }}
          />
          {isUser && (
            <Action.Open
              title="Open Profile"
              icon={Icon.Person}
              target={profileUrl(recent.target)}
              application={browser}
              shortcut={Keyboard.Shortcut.Common.Open}
            />
          )}
          <Action.CopyToClipboard
            title="Copy Chat Link"
            icon={Icon.Clipboard}
            content={isUser ? dmUrl(recent.target) : threadUrl(recent.target)}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        </ActionPanel.Section>
        <ActionPanel.Section>
          <Action.Push
            title="Save as Nickname"
            icon={Icon.Hashtag}
            shortcut={Keyboard.Shortcut.Common.Save}
            target={
              <BindingForm
                mode="add"
                seed={{
                  kind: recent.kind,
                  target: recent.target,
                  nickname: isUser
                    ? recent.target
                    : `group-${recent.target.slice(-6)}`,
                }}
                onSave={revalidate}
              />
            }
          />
          {isUser && (
            <Action
              title="Save as Favorite"
              icon={Icon.Star}
              onAction={() =>
                runUpdate(
                  () => addFavorite(recent.target),
                  "Could Not Save Favorite",
                )
              }
            />
          )}
          <Action
            title="Remove from Recents"
            icon={Icon.Clock}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={() =>
              runUpdate(
                () => removeRecent(recent.kind, recent.target),
                "Could Not Update Recents",
              )
            }
          />
          {addNicknameAction}
          <Action
            title="Clear Recents"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.RemoveAll}
            onAction={confirmClearRecents}
          />
        </ActionPanel.Section>
      </ActionPanel>
    );
  }

  if (error) {
    return (
      <List isLoading={isLoading} searchBarPlaceholder={searchPlaceholder}>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could Not Load Shortcuts"
          description="Try loading your saved chats again."
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder={searchPlaceholder}>
      {!isLoading && (
        <List.EmptyView
          icon={hasItems ? Icon.MagnifyingGlass : Icon.Hashtag}
          title={hasItems ? "No Matching Shortcuts" : "No Nicknames Yet"}
          description={
            hasItems
              ? undefined
              : "Add a nickname for a DM or group chat, then use Open Instagram Chat."
          }
          actions={
            <ActionPanel>
              {addNicknameAction}
              <Action
                title="Open Inbox"
                icon={Icon.Envelope}
                onAction={openQuickLink(inboxUrl)}
              />
            </ActionPanel>
          }
        />
      )}

      {!isLoading && !hasItems && (
        <List.Item
          id="first-nickname"
          title="Add Nickname"
          subtitle="Save a shortcut to a DM or group chat"
          icon={Icon.Plus}
          actions={<ActionPanel>{addNicknameAction}</ActionPanel>}
        />
      )}
      <List.Section title="Quick Links">
        <List.Item
          id="quick:inbox"
          title="Inbox"
          icon={Icon.Envelope}
          actions={
            <ActionPanel>
              <Action
                title="Open Inbox"
                icon={Icon.Envelope}
                onAction={openQuickLink(inboxUrl)}
              />
              {addNicknameAction}
            </ActionPanel>
          }
        />
        <List.Item
          id="quick:explore"
          title="Explore"
          icon={Icon.Binoculars}
          actions={
            <ActionPanel>
              <Action
                title="Open Explore"
                icon={Icon.Binoculars}
                onAction={openQuickLink(exploreUrl)}
              />
              {addNicknameAction}
            </ActionPanel>
          }
        />
        <List.Item
          id="quick:reels"
          title="Reels"
          icon={Icon.Video}
          actions={
            <ActionPanel>
              <Action
                title="Open Reels"
                icon={Icon.Video}
                onAction={openQuickLink(reelsUrl)}
              />
              {addNicknameAction}
            </ActionPanel>
          }
        />
      </List.Section>

      {bindings.length > 0 && (
        <List.Section title="Nicknames" subtitle={`${bindings.length}`}>
          {bindings.map((binding) => {
            const accessories: List.Item.Accessory[] = [
              {
                tag: {
                  value: binding.kind === "group" ? "Group" : "DM",
                },
              },
            ];
            if (binding.tag) accessories.push({ tag: { value: binding.tag } });
            if (binding.pinned) {
              accessories.push({ icon: Icon.Pin, tooltip: "Pinned" });
            }

            return (
              <List.Item
                key={`binding:${binding.nickname}`}
                id={`binding:${binding.nickname}`}
                title={binding.nickname}
                subtitle={
                  binding.kind === "user"
                    ? `@${binding.target}`
                    : `thread ${binding.target}`
                }
                icon={binding.kind === "group" ? Icon.TwoPeople : Icon.Person}
                keywords={bindingSearchHaystack(binding)}
                accessories={accessories}
                actions={bindingActions(binding)}
              />
            );
          })}
        </List.Section>
      )}

      {favorites.length > 0 && (
        <List.Section title="Favorites" subtitle={`${favorites.length}`}>
          {favorites.map((favorite) => {
            const accessories: List.Item.Accessory[] = [];
            if (favorite.tag) {
              accessories.push({ tag: { value: favorite.tag } });
            }
            if (favorite.pinned) {
              accessories.push({ icon: Icon.Pin, tooltip: "Pinned" });
            }
            return (
              <List.Item
                key={`favorite:${favorite.username}`}
                id={`favorite:${favorite.username}`}
                title={favorite.alias ?? `@${favorite.username}`}
                subtitle={favorite.alias ? `@${favorite.username}` : undefined}
                icon={Icon.Star}
                keywords={contactSearchHaystack(favorite)}
                accessories={accessories.length > 0 ? accessories : undefined}
                actions={favoriteActions(favorite)}
              />
            );
          })}
        </List.Section>
      )}

      {recents.length > 0 && (
        <List.Section title="Recents" subtitle={`${recents.length}`}>
          {recents.map((recent) => (
            <List.Item
              key={`recent:${recent.kind}:${recent.target}`}
              id={`recent:${recent.kind}:${recent.target}`}
              title={
                recent.kind === "user"
                  ? `@${recent.target}`
                  : `Group ${recent.target}`
              }
              subtitle={recent.kind === "group" ? "Group chat" : undefined}
              icon={recent.kind === "group" ? Icon.TwoPeople : Icon.Clock}
              keywords={[
                recent.target,
                recent.kind,
                recent.kind === "group" ? "gcs" : "dm",
              ]}
              actions={recentActions(recent)}
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}

function FavoriteForm({
  favorite,
  onSave,
}: {
  favorite: Favorite;
  onSave: () => Promise<unknown>;
}) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ alias: string; tag: string }>({
    initialValues: { alias: favorite.alias ?? "", tag: favorite.tag ?? "" },
    validation: {
      alias: (value) =>
        value && value.trim().length > aliasMaxLength
          ? `Keep display names to ${aliasMaxLength} characters or fewer.`
          : undefined,
      tag: (value) =>
        value && value.trim().length > tagMaxLength
          ? `Keep tags to ${tagMaxLength} characters or fewer.`
          : undefined,
    },
    async onSubmit({ alias, tag }) {
      try {
        await updateFavorite(favorite.username, { alias, tag });
      } catch (error) {
        await showFailureToast(error, { title: "Could Not Update Favorite" });
        return false;
      }
      await onSave();
      pop();
    },
  });

  return (
    <Form
      navigationTitle="Edit Favorite"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Update Favorite"
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Display Name"
        placeholder={`@${favorite.username}`}
        info="Use Save as Nickname to create a launcher shortcut."
        {...itemProps.alias}
      />
      <Form.TextField
        title="Tag"
        placeholder="Optional label"
        {...itemProps.tag}
      />
    </Form>
  );
}

type BindingFormValues = {
  nickname: string;
  kind: string;
  target: string;
  tag: string;
};

function BindingForm({
  mode,
  initial,
  seed,
  onSave,
}: {
  mode: "add" | "edit";
  initial?: Binding;
  seed?: {
    nickname?: string;
    kind: BindingKind;
    target: string;
    tag?: string;
  };
  onSave: () => Promise<unknown>;
}) {
  const { pop } = useNavigation();
  const startingKind = initial?.kind ?? seed?.kind ?? "user";
  const { handleSubmit, itemProps, values } = useForm<BindingFormValues>({
    initialValues: {
      nickname: initial?.nickname ?? seed?.nickname ?? "",
      kind: startingKind,
      target: initial?.target
        ? initial.kind === "user"
          ? `@${initial.target}`
          : threadUrl(initial.target)
        : seed?.target
          ? seed.kind === "user"
            ? `@${seed.target}`
            : seed.target
          : "",
      tag: initial?.tag ?? seed?.tag ?? "",
    },
    validation: {
      nickname: (value) =>
        normalizeNickname(value)
          ? undefined
          : `Use 1–${nicknameMaxLength} characters: letters, numbers, spaces, . _ : -`,
      target: (value) => {
        const kind = (
          values.kind === "group" ? "group" : "user"
        ) as BindingKind;
        if (kind === "user") {
          return normalizeUsername(value) ? undefined : usernameHint;
        }
        return normalizeThreadId(value) ? undefined : threadHint;
      },
      tag: (value) =>
        !value?.trim() || value.trim().length <= tagMaxLength
          ? undefined
          : `Keep tags to ${tagMaxLength} characters or fewer.`,
    },
    async onSubmit(formValues) {
      try {
        await upsertBinding({
          nickname: formValues.nickname,
          kind: formValues.kind === "group" ? "group" : "user",
          target: formValues.target,
          tag: formValues.tag,
          previousNickname: mode === "edit" ? initial?.nickname : undefined,
          pinned: initial?.pinned,
        });
      } catch (caught) {
        await showFailureToast(caught, {
          title:
            mode === "add"
              ? "Could Not Save Nickname"
              : "Could Not Update Nickname",
        });
        return false;
      }

      await onSave();
      pop();
    },
  });

  return (
    <Form
      navigationTitle={mode === "add" ? "Add Nickname" : "Edit Nickname"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={mode === "add" ? "Save Nickname" : "Update Nickname"}
            icon={mode === "add" ? Icon.Plus : Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Nickname"
        placeholder="book club, design team, coach…"
        info="Enter this nickname in Open Instagram Chat."
        {...itemProps.nickname}
      />
      <Form.Dropdown title="Type" {...itemProps.kind}>
        <Form.Dropdown.Item value="user" title="1:1 DM (username)" />
        <Form.Dropdown.Item value="group" title="Group chat (thread)" />
      </Form.Dropdown>
      <Form.TextField
        title={values.kind === "group" ? "Thread" : "Username"}
        placeholder={
          values.kind === "group"
            ? "Thread ID or instagram.com/direct/t/…"
            : "@username or profile URL"
        }
        info={values.kind === "group" ? threadHint : usernameHint}
        {...itemProps.target}
      />
      <Form.TextField
        title="Tag"
        placeholder="Optional label"
        info={`Searchable label. Max ${tagMaxLength} characters.`}
        {...itemProps.tag}
      />
      <Form.Description text="Opens a public Instagram deep link in your browser. Group threads require an Instagram session in that browser." />
    </Form>
  );
}
