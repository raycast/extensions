import * as PodsControlCli from "../cli/client";
import { CliError } from "../cli/errors";
import { type SubtitleRevision } from "../commands/launch-context";
import { recordSettledConfirmedStateReports } from "../confirmed-state/write";
import { conversationAwarenessHud } from "../features/presentation";
import { ToastManager } from "../feedback/toast-manager";
import { publishConversationAwarenessSubtitle } from "../subtitles/feature-subtitles";
import { extractConfirmedStateReportFromError, runWithSubtitleOperation, showCliFailure } from "./control-operation";
import type { ConfirmedStateReport, ConversationAwarenessState } from "../features/types";

function recordConversationAwarenessReport(confirmedReport: ConfirmedStateReport<ConversationAwarenessState>): void {
  recordSettledConfirmedStateReports({ conversationAwareness: { status: "fulfilled", value: confirmedReport } });
}

export async function runToggleConversationAwarenessCommand(): Promise<void> {
  const toast = new ToastManager({
    loading: "Toggling Conversation Awareness...",
    success: "Toggled Conversation Awareness",
    failure: "Failed to toggle Conversation Awareness",
  });
  await toast.setToLoading();

  const run = async (revision: SubtitleRevision): Promise<void> => {
    try {
      const reportBeforeToggle = await PodsControlCli.getConversationAwareness();
      const nextState: ConversationAwarenessState = reportBeforeToggle.state === "on" ? "off" : "on";
      const confirmedReport = await PodsControlCli.setConversationAwareness(nextState);
      recordConversationAwarenessReport(confirmedReport);
      await publishConversationAwarenessSubtitle(confirmedReport.state, revision);
      await toast.setToSuccess({ titleOverride: conversationAwarenessHud(confirmedReport.state) });
    } catch (error) {
      const carriedReport = extractConfirmedStateReportFromError(
        error,
        PodsControlCli.extractConversationAwarenessReport,
      );
      if (carriedReport) recordConversationAwarenessReport(carriedReport);
      await publishConversationAwarenessSubtitle(carriedReport?.state ?? null, revision);
      if (error instanceof CliError && error.code === "unsupported") {
        await toast.setToFailure({
          titleOverride: "Conversation Awareness not supported",
          error: new Error("Your connected device doesn't support Conversation Awareness."),
        });
        return;
      }
      await showCliFailure(toast, error);
    }
  };

  await runWithSubtitleOperation("conversation-awareness", toast, run);
}
