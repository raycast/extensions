import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Icon,
  type LaunchProps,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import PasswordForm from "./components/password-form";
import { getPasswordIcon, getPasswords, removePassword, type SavedPassword } from "./lib/passwords";

export default function PdfPasswords({ launchContext }: LaunchProps<{ launchContext: { action?: "add" } }>) {
  const { push, pop } = useNavigation();
  const { data: passwords, isLoading, error, revalidate } = usePromise(getPasswords);
  const [isAddingFromLaunch, setIsAddingFromLaunch] = useState(launchContext?.action === "add");
  const [revealedId, setRevealedId] = useState<string>();
  const [isRemoving, setIsRemoving] = useState(false);

  async function handleRemove(entry: SavedPassword) {
    if (isRemoving) return;
    if (
      !(await confirmAlert({
        title: `Remove “${entry.name}”?`,
        message: "This password will no longer be used to unlock PDFs.",
        primaryAction: { title: "Remove Password", style: Alert.ActionStyle.Destructive },
      }))
    ) {
      return;
    }
    setIsRemoving(true);
    try {
      await removePassword(entry.id);
      setRevealedId(undefined);
      await revalidate();
      await showToast({ style: Toast.Style.Success, title: "Password removed", message: entry.name });
    } catch (error) {
      await showFailureToast(error, { title: "Could not remove password" });
    } finally {
      setIsRemoving(false);
    }
  }

  function showPasswordForm(entry?: SavedPassword) {
    setRevealedId(undefined);
    push(
      <PasswordForm
        entry={entry}
        onSaved={() => {
          void revalidate();
          pop();
        }}
      />,
    );
  }

  if (isAddingFromLaunch) {
    return (
      <PasswordForm
        onSaved={() => {
          void revalidate();
          setIsAddingFromLaunch(false);
        }}
      />
    );
  }

  const addAction = <Action title="Add Password" icon={Icon.Plus} onAction={() => showPasswordForm()} />;

  return (
    <List
      navigationTitle="PDF Passwords"
      searchBarPlaceholder="Search passwords by name..."
      isLoading={isLoading || isRemoving}
      onSelectionChange={() => setRevealedId(undefined)}
    >
      <List.EmptyView
        icon={error ? Icon.ExclamationMark : Icon.Key}
        title={error ? "Could Not Load Passwords" : "No Saved Passwords"}
        description={error ? "Try loading your passwords again." : "Add a password to start unlocking PDFs."}
        actions={
          <ActionPanel>
            {error ? <Action title="Retry" icon={Icon.RotateClockwise} onAction={revalidate} /> : addAction}
          </ActionPanel>
        }
      />
      {passwords?.map((entry) => {
        const revealed = entry.id === revealedId;
        return (
          <List.Item
            key={entry.id}
            id={entry.id}
            icon={getPasswordIcon(entry.icon)}
            title={entry.name}
            subtitle={revealed ? entry.password : "••••••••"}
            actions={
              <ActionPanel>
                <Action
                  title={revealed ? "Hide Password" : "Reveal Password"}
                  icon={revealed ? Icon.EyeSlash : Icon.Eye}
                  onAction={() => setRevealedId(revealed ? undefined : entry.id)}
                />
                {addAction}
                <Action title="Edit Password" icon={Icon.Pencil} onAction={() => showPasswordForm(entry)} />
                <Action
                  title="Remove Password"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={() => handleRemove(entry)}
                  shortcut={{ macOS: { modifiers: ["ctrl"], key: "x" }, Windows: { modifiers: ["ctrl"], key: "x" } }}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
