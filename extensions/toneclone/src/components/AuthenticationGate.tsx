import { Action, ActionPanel, Detail, List, openExtensionPreferences, Icon } from "@raycast/api";
import { ComponentType, ReactNode } from "react";
import { SignInError } from "../sign-in-error";
import { usePromise } from "@raycast/utils";
import { authorize } from "../auth";

export default function AuthenticationGate({ children }: { children: ReactNode }) {
  const { data, isLoading, revalidate } = usePromise(async () => {
    try {
      await authorize();
      return { ready: true };
    } catch (reason) {
      return {
        ready: false,
        error:
          reason instanceof SignInError
            ? reason.message
            : "Sign in to ToneClone, or enter an API key in extension preferences.",
      };
    }
  });
  if (data?.ready) return <>{children}</>;
  const error = isLoading ? undefined : data?.error;
  return (
    <List isLoading={!error} searchBarPlaceholder="Connect to ToneClone...">
      <List.EmptyView
        title="Connect to ToneClone"
        description={error ?? "Continue sign-in in your browser"}
        icon="toneclone-icon.png"
        actions={
          <ActionPanel>
            <Action title="Sign in with ToneClone" icon={Icon.Person} onAction={() => void revalidate()} />
            <Action title="Use an API Key Instead" icon={Icon.Key} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
    </List>
  );
}

export function withAuthentication(Command: ComponentType) {
  return function AuthenticatedCommand() {
    return (
      <AuthenticationGate>
        <Command />
      </AuthenticationGate>
    );
  };
}

export function withBrowserAuthentication(Command: ComponentType) {
  const Connected = withAuthentication(Command);
  return function BrowserCommand() {
    if (process.platform === "win32") {
      return (
        <Detail markdown="Browser tab access is available only on macOS. On Windows, copy the text into Write with ToneClone or select your own writing and run Train from Selection." />
      );
    }
    return <Connected />;
  };
}
