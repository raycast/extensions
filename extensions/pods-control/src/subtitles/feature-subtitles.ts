import * as PodsControlCli from "../cli/client";
import { type SubtitleRevision } from "../commands/launch-context";
import { recordSettledConfirmedStateReports, type SettledConfirmedStateReport } from "../confirmed-state/write";
import { conversationAwarenessSubtitle, listeningModeSubtitle } from "../features/presentation";
import { publishCommandSubtitle, resetCommandSubtitle, withSubtitleOperation } from "../subtitles/coordination";
import type { ConfirmedStateReport, ConversationAwarenessState, ListeningModes } from "../features/types";

async function settleConfirmedStateReport<State>(
  requestConfirmedStateReport: () => Promise<ConfirmedStateReport<State>>,
): Promise<SettledConfirmedStateReport<State>> {
  try {
    return { status: "fulfilled", value: await requestConfirmedStateReport() };
  } catch (error) {
    return { status: "rejected", reason: error };
  }
}

function extractConfirmedState<State>(settledReport: SettledConfirmedStateReport<State>): State | null {
  return settledReport.status === "fulfilled" ? settledReport.value.state : null;
}

export async function publishListeningModeSubtitle(
  mode: ListeningModes | null,
  revision?: SubtitleRevision,
): Promise<void> {
  if (mode) {
    await publishCommandSubtitle(listeningModeSubtitle(mode), { channel: "listening-mode", revision });
  } else {
    await resetCommandSubtitle({ channel: "listening-mode", revision });
  }
}

export async function publishConversationAwarenessSubtitle(
  state: ConversationAwarenessState | null,
  revision?: SubtitleRevision,
): Promise<void> {
  if (state) {
    await publishCommandSubtitle(conversationAwarenessSubtitle(state), { channel: "conversation-awareness", revision });
  } else {
    await resetCommandSubtitle({ channel: "conversation-awareness", revision });
  }
}

export async function refreshListeningModeSubtitle(): Promise<void> {
  try {
    await withSubtitleOperation("listening-mode", async (revision) => {
      const settledListeningModeReport = await settleConfirmedStateReport(PodsControlCli.getListeningMode);
      recordSettledConfirmedStateReports({ listeningMode: settledListeningModeReport });
      await publishListeningModeSubtitle(extractConfirmedState(settledListeningModeReport), revision);
    });
  } catch (error) {
    console.error("Failed to coordinate listening-mode refresh", error);
  }
}

export async function refreshConversationAwarenessSubtitle(): Promise<void> {
  try {
    await withSubtitleOperation("conversation-awareness", async (revision) => {
      const settledConversationAwarenessReport = await settleConfirmedStateReport(
        PodsControlCli.getConversationAwareness,
      );
      recordSettledConfirmedStateReports({ conversationAwareness: settledConversationAwarenessReport });
      await publishConversationAwarenessSubtitle(extractConfirmedState(settledConversationAwarenessReport), revision);
    });
  } catch (error) {
    console.error("Failed to coordinate Conversation Awareness refresh", error);
  }
}
