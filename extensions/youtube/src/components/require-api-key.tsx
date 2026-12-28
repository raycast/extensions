import { Action, ActionPanel, Detail, getPreferenceValues, openExtensionPreferences } from "@raycast/api";
import type { ReactNode } from "react";

export function RequireApiKey({ children }: { children: ReactNode }) {
  if (getPreferenceValues<Preferences>().apikey?.trim()) return <>{children}</>;
  return (
    <Detail
      markdown={
        "# YouTube Data API key required\n\nSet your API key in the extension preferences or use Quick Search to search in your browser without a key."
      }
      actions={
        <ActionPanel>
          <Action title="Open Extension Preferences" onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}
