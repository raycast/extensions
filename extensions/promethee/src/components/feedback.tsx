import { Action, ActionPanel, Icon, List, showToast, Toast } from "@raycast/api";

import { describeError } from "../api/errors";
import { connect, disconnectAccount } from "../api/promethee";

export function ErrorList({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const info = describeError(error);
  const connectFirst = info.kind === "unauthenticated" || info.kind === "cancelled" || info.kind === "oauth";
  return (
    <List>
      <List.EmptyView
        icon={Icon.ExclamationMark}
        title={info.title}
        description={info.description}
        actions={
          <ActionPanel>
            {connectFirst ? (
              <Action title="Connect Promethee" icon={Icon.Person} onAction={() => signIn(onRetry)} />
            ) : null}
            <Action
              title={info.kind === "offline" ? "Retry" : "Try Again"}
              icon={Icon.ArrowClockwise}
              onAction={onRetry}
            />
          </ActionPanel>
        }
      />
    </List>
  );
}

export async function signIn(onDone?: () => void): Promise<void> {
  try {
    await connect();
    await showToast({ style: Toast.Style.Success, title: "Connected to Promethee" });
    onDone?.();
  } catch (error) {
    await showError(error);
  }
}

export async function signOut(onDone?: () => void): Promise<void> {
  try {
    await disconnectAccount();
    await showToast({ style: Toast.Style.Success, title: "Disconnected from Promethee" });
    onDone?.();
  } catch (error) {
    await showError(error);
  }
}

export async function showError(error: unknown): Promise<void> {
  const info = describeError(error);
  await showToast({ style: Toast.Style.Failure, title: info.title, message: info.description });
}

export function DisconnectAction({ onDone }: { onDone?: () => void }) {
  return <Action title="Disconnect" icon={Icon.XMarkCircle} onAction={() => signOut(onDone)} />;
}
