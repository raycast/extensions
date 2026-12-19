import { LaunchProps, showHUD } from "@raycast/api";
import { createClientMessageId } from "./lib/client";
import { showIssueToast } from "./lib/feedback";
import { sentMessageHud } from "./lib/messages";
import { performQuickMessage } from "./lib/quick-message-flow";
import { createProductionClient, raycastHistoryStore, readExtensionPreferences } from "./lib/runtime";

type QuickMessageArguments = {
  message?: string;
};

export default async function Command(props: LaunchProps<{ arguments: QuickMessageArguments }>) {
  try {
    const preferences = readExtensionPreferences();
    const result = await performQuickMessage({
      message: props.arguments?.message ?? "",
      defaultAgent: preferences.defaultAgent,
      client: createProductionClient(preferences.automationFolder),
      store: raycastHistoryStore(),
      createClientMessageId,
      now: () => new Date().toISOString(),
    });

    if (result.ok) {
      await showHUD(sentMessageHud(result.agentName));
      return;
    }

    await showIssueToast(result.issue);
  } catch {
    await showIssueToast("invalid-response");
  }
}
