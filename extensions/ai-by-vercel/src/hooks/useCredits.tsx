import { Action, ActionPanel, Icon, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { gatewaySettings } from "../gateway-settings";
import { loadCredits } from "../services/credits";

const dashboard = "https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway";

export function useCredits(view: "token-pass" | "gateway") {
  const [reload, setReload] = useState(0);
  const { data, error, isLoading } = usePromise(
    (attempt: number) => loadCredits(gatewaySettings(), attempt > 0),
    [reload],
  );
  const pass = view === "token-pass";
  const actions = (
    <ActionPanel>
      <Action.OpenInBrowser
        title={pass ? "Open Token Pass" : "Open AI Gateway"}
        url={pass ? dashboard + "%2Ftoken-pass" : dashboard}
      />
      <Action title="Refresh Credits" icon={Icon.ArrowClockwise} onAction={() => setReload((value) => value + 1)} />
      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel>
  );
  return { credits: data, isLoading, error: error?.message, actions };
}
