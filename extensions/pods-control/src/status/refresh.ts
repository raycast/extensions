import { launchCommand, LaunchType, showToast, Toast } from "@raycast/api";
import * as PodsControlCli from "../cli/client";
import { type SubtitleRevision } from "../commands/launch-context";
import { CYCLE_LISTENING_MODE_COMMAND_NAME, TOGGLE_CONVERSATION_AWARENESS_COMMAND_NAME } from "../commands/names";
import { recordSettledConfirmedStateReports, type SettledConfirmedStateReport } from "../confirmed-state/write";
import { formatStatusSubtitle } from "../features/presentation";
import { publishCommandSubtitle, resetCommandSubtitle, withSubtitleSnapshotOperation } from "../subtitles/coordination";
import { finishToast } from "./feedback";
import { hasTotalReadFailure, type StatusRefreshResult } from "./result";
import type {
  ConversationAwarenessSubtitleRefreshContext,
  ListeningModeSubtitleRefreshContext,
} from "../commands/launch-context";
import type { StatusSnapshot, ConversationAwarenessState, ListeningModes } from "../features/types";
import type { SubtitleDispatchResult } from "./result";

// Each feature command publishes its own subtitle.
async function dispatchSubtitleRefreshes(
  mode: ListeningModes | null,
  state: ConversationAwarenessState | null,
  listeningRevision?: SubtitleRevision,
  conversationRevision?: SubtitleRevision,
): Promise<SubtitleDispatchResult> {
  const listeningContext: ListeningModeSubtitleRefreshContext = {
    operation: "refresh-listening-mode-subtitle",
    mode,
    ...(listeningRevision ? { revision: listeningRevision } : {}),
  };
  const conversationContext: ConversationAwarenessSubtitleRefreshContext = {
    operation: "refresh-conversation-awareness-subtitle",
    state,
    ...(conversationRevision ? { revision: conversationRevision } : {}),
  };
  const [listeningMode, conversationAwareness] = await Promise.allSettled([
    launchCommand({
      name: CYCLE_LISTENING_MODE_COMMAND_NAME,
      type: LaunchType.Background,
      context: listeningContext,
    }),
    launchCommand({
      name: TOGGLE_CONVERSATION_AWARENESS_COMMAND_NAME,
      type: LaunchType.Background,
      context: conversationContext,
    }),
  ]);

  return { listeningMode, conversationAwareness };
}

function logSubtitleDispatchFailures(result: SubtitleDispatchResult): void {
  if (result.listeningMode.status === "rejected") {
    console.error("Failed to dispatch Cycle Listening Mode subtitle refresh", result.listeningMode.reason);
  }
  if (result.conversationAwareness.status === "rejected") {
    console.error(
      "Failed to dispatch Toggle Conversation Awareness subtitle refresh",
      result.conversationAwareness.reason,
    );
  }
}

export async function resetStatusSubtitles(): Promise<void> {
  try {
    await withSubtitleSnapshotOperation(async (revision) => {
      await resetCommandSubtitle({ channel: "status", revision });
      logSubtitleDispatchFailures(await dispatchSubtitleRefreshes(null, null, revision, revision));
    });
  } catch (error) {
    console.error("Failed to coordinate status subtitle reset", error);
  }
}

function statusSnapshot(result: {
  listeningMode: PromiseSettledResult<ListeningModes>;
  conversationAwareness: PromiseSettledResult<ConversationAwarenessState>;
}): StatusSnapshot {
  return {
    listeningMode: result.listeningMode.status === "fulfilled" ? result.listeningMode.value : null,
    conversationAwareness:
      result.conversationAwareness.status === "fulfilled" ? result.conversationAwareness.value : null,
  };
}

async function publishStatusSubtitle(
  result: {
    listeningMode: PromiseSettledResult<ListeningModes>;
    conversationAwareness: PromiseSettledResult<ConversationAwarenessState>;
  },
  revision: SubtitleRevision,
): Promise<void> {
  const subtitle = formatStatusSubtitle(statusSnapshot(result));
  if (subtitle) {
    await publishCommandSubtitle(subtitle, { channel: "status", revision });
  } else if (hasTotalReadFailure(result, "no-device")) {
    await publishCommandSubtitle("Not connected", { channel: "status", revision });
  } else if (hasTotalReadFailure(result, "unavailable")) {
    await resetCommandSubtitle({ channel: "status", revision });
  }
  // A transient failure is not evidence that the last confirmed state changed.
}

function rejectedStatusReadResult(reason: unknown): {
  listeningMode: PromiseRejectedResult;
  conversationAwareness: PromiseRejectedResult;
} {
  return {
    listeningMode: { status: "rejected", reason },
    conversationAwareness: { status: "rejected", reason },
  };
}

function extractSettledState<State>(settledReport: SettledConfirmedStateReport<State>): PromiseSettledResult<State> {
  return settledReport.status === "fulfilled"
    ? { status: "fulfilled", value: settledReport.value.state }
    : settledReport;
}

export async function refreshStatus(): Promise<StatusRefreshResult> {
  try {
    return await withSubtitleSnapshotOperation(async (revision) => {
      const [settledListeningModeReport, settledConversationAwarenessReport] = await Promise.allSettled([
        PodsControlCli.getListeningMode(),
        PodsControlCli.getConversationAwareness(),
      ]);
      recordSettledConfirmedStateReports({
        listeningMode: settledListeningModeReport,
        conversationAwareness: settledConversationAwarenessReport,
      });
      const listeningMode = extractSettledState(settledListeningModeReport);
      const conversationAwareness = extractSettledState(settledConversationAwarenessReport);
      const result = { listeningMode, conversationAwareness };

      await publishStatusSubtitle(result, revision);

      const subtitleDispatch = await dispatchSubtitleRefreshes(
        listeningMode.status === "fulfilled" ? listeningMode.value : null,
        conversationAwareness.status === "fulfilled" ? conversationAwareness.value : null,
        revision,
        revision,
      );
      return { ...result, subtitleDispatch };
    });
  } catch (reason) {
    // Omit the revision so the feature commands read again instead of clearing their subtitles.
    const result = rejectedStatusReadResult(reason);
    const subtitleDispatch = await dispatchSubtitleRefreshes(null, null);
    return { ...result, subtitleDispatch };
  }
}

export async function runStatusRefresh({ showFeedback }: { showFeedback: boolean }): Promise<void> {
  const toast = showFeedback
    ? await showToast({
        style: Toast.Style.Animated,
        title: "Reading status...",
      })
    : null;
  const result = await refreshStatus();

  if (toast) {
    await finishToast(toast, result);
  } else {
    logSubtitleDispatchFailures(result.subtitleDispatch);
  }
}
