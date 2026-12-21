import { Action, ActionPanel, List, openExtensionPreferences, Icon } from "@raycast/api";
import { ComponentType, ReactNode, useEffect, useState } from "react";
import { authorize } from "../auth";

export default function AuthenticationGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setError(undefined);
    authorize().then(
      () => {
        if (active) setReady(true);
      },
      () => {
        if (active) setError("Sign in to ToneClone, or enter an API key in extension preferences.");
      },
    );
    return () => {
      active = false;
    };
  }, [attempt]);
  if (ready) return <>{children}</>;
  return (
    <List isLoading={!error} searchBarPlaceholder="Connect to ToneClone...">
      <List.EmptyView
        title="Connect to ToneClone"
        description={error ?? "Continue sign-in in your browser"}
        icon="toneclone-icon.png"
        actions={
          <ActionPanel>
            <Action title="Sign in with ToneClone" icon={Icon.Person} onAction={() => setAttempt(attempt + 1)} />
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
