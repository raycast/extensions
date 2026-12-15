import { Action, ActionPanel, Detail } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { BadPreferenceKey, Connect } from "./connect-view";
import { checkStoredKey } from "./session";

// Asks Kanso whether it still accepts the key, so a key revoked in the app
// leads back to setup instead of a stale "Connected".
export default function Command() {
  const { data, isLoading, error, revalidate } = usePromise(checkStoredKey, [], {
    failureToastOptions: { title: "Couldn't check the connection" },
  });

  if (error) {
    return (
      <Detail
        markdown={`# Couldn't check the connection\n\n${error.message}`}
        actions={
          <ActionPanel>
            <Action title="Try Again" onAction={revalidate} />
          </ActionPanel>
        }
      />
    );
  }
  if (isLoading || !data) return <Detail isLoading markdown="" />;
  if (data.step === "bad-preference") return <BadPreferenceKey />;
  if (data.step === "ready") {
    return (
      <Detail
        markdown={
          "# Connected to Kanso\n\nKanso accepts this Raycast's key. Revoke it under Kanso › Settings › Local API › Paired apps to disconnect."
        }
      />
    );
  }
  return <Connect onConnected={revalidate} />;
}
