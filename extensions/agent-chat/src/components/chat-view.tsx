import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  Keyboard,
  List,
  PopToRootType,
  closeMainWindow,
  showToast,
  Toast,
  openExtensionPreferences,
} from "@raycast/api";
import { useEffect, useMemo, useState } from "react";
import { showFailureToast } from "@raycast/utils";
import { reloadBlockedProfile } from "../hooks/use-settings";
import { ManageSettings } from "./settings-view";
import { createHiddenReplyReminder } from "../lib/hidden-reply";
import { useWorkflowSession } from "../hooks/use-workflow-session";
import { useAccountBalance } from "../hooks/use-account-balance";
import {
  type RequestSummary,
  type Turn,
  messageText,
  requestMetrics,
  sessionMetrics,
  transcript,
} from "../lib/conversation";
import {
  answerMarkdown,
  conversationMarkdown,
  conversationPrimaryAction,
  previewText,
  rowStatus,
} from "../lib/chat-presentation";
import {
  type Profile,
  modelId,
  PREFERENCES_PROFILE_ID,
  missingApiKey,
} from "../lib/model";
import type { ChatStart, ReplacementOutcome } from "../lib/workflow";
import { ModelPicker } from "./model-picker";
import { ChatMetadata } from "./chat-metadata";
import { ChangePreview } from "./change-preview";
import {
  FollowUpComposer,
  MessageComposer,
  multilineShortcut,
} from "./message-composer";

function CopyResponse({
  turn,
  shortcut,
}: {
  turn: Turn;
  shortcut?: Keyboard.Shortcut;
}) {
  return turn.answer ? (
    <Action.CopyToClipboard
      title={
        turn.status === "complete" ? "Copy Response" : "Copy Partial Response"
      }
      content={turn.answer}
      shortcut={shortcut}
      concealed
    />
  ) : null;
}

function PasteResponse({ turn }: { turn: Turn }) {
  return turn.answer && turn.status !== "streaming" ? (
    <Action.Paste
      title={
        turn.status === "complete" ? "Paste Response" : "Paste Partial Response"
      }
      content={turn.answer}
    />
  ) : null;
}

function TextDetail({ title, text }: { title: string; text: string }) {
  return (
    <Detail
      navigationTitle={title}
      markdown={text}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard
            title={`Copy ${title}`}
            content={text}
            concealed
          />
        </ActionPanel>
      }
    />
  );
}

function ResponseDetail({
  turn,
  replacement,
}: {
  turn: Turn;
  replacement?: ReplacementOutcome;
}) {
  return (
    <Detail
      navigationTitle="Response"
      markdown={answerMarkdown(turn, replacement)}
      actions={
        turn.answer ? (
          <ActionPanel>
            <CopyResponse turn={turn} />
            <PasteResponse turn={turn} />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}

function InspectTurnActions({
  turn,
  request = turn,
}: {
  turn: Turn;
  request?: RequestSummary;
}) {
  return (
    <>
      <Action.Push
        title="View Original Message"
        icon={Icon.Document}
        target={
          <TextDetail title="Original Message" text={messageText(turn)} />
        }
      />
      <Action.Push
        title="View Request Details"
        icon={Icon.Info}
        target={
          <Detail
            navigationTitle="Request Details"
            markdown={requestMetrics(request)}
          />
        }
      />
    </>
  );
}

/** Individual response tools remain available without a permanent sidebar. */
function MessageBrowser({
  turns,
  replacement,
}: {
  turns: readonly Turn[];
  replacement?: ReplacementOutcome;
}) {
  return (
    <List navigationTitle="Messages" searchBarPlaceholder="Find a message…">
      {[...turns].reverse().map((turn) => {
        const status = rowStatus(turn, replacement);
        return (
          <List.Item
            key={turn.id}
            title={previewText(turn.question)}
            icon={Icon.SpeechBubble}
            accessories={status ? [{ text: status }] : []}
            actions={
              <ActionPanel>
                <Action.Push
                  title="View Response"
                  icon={Icon.Maximize}
                  target={
                    <ResponseDetail turn={turn} replacement={replacement} />
                  }
                />
                <CopyResponse turn={turn} />
                <PasteResponse turn={turn} />
                <ActionPanel.Section title="Details">
                  <InspectTurnActions turn={turn} />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

export function ChatView({
  profiles: initialProfiles,
  start,
  pushed = false,
}: {
  profiles: Profile[];
  start: ChatStart & { profileId: string };
  pushed?: boolean;
}) {
  const [profiles, setProfiles] = useState(initialProfiles);
  const {
    chat,
    intent,
    replacementOutcome,
    preview,
    applyPreview,
    profile,
    draft,
    setDraft,
    context,
    replacing,
    locked,
    sendText,
    regenerateLatest,
    retryWithModel,
    selectProfile,
    newChat,
    cancelAutomaticReplacement,
  } = useWorkflowSession(profiles, start);

  const reminder = useMemo(
    () =>
      createHiddenReplyReminder(
        chat.session,
        () => closeMainWindow({ popToRootType: PopToRootType.Suspended }),
        async (status) => {
          await showToast(
            status === "complete" ? Toast.Style.Success : Toast.Style.Failure,
            status === "complete"
              ? "Agent Chat: reply ready"
              : "Agent Chat: request failed",
          );
        },
      ),
    [chat.session],
  );
  useEffect(() => reminder.cancel, [reminder]);
  const latest = chat.turns.at(-1);
  const balance = useAccountBalance(
    profile,
    Boolean(latest),
    chat.stats.requests,
  );
  const modelName =
    profile.id === PREFERENCES_PROFILE_ID ? modelId(profile) : profile.name;
  const title = pushed ? (intent.title ?? "Chat with AI") : undefined;
  const submit = (text: string) => Boolean(sendText(text));
  const modelPicker = (
    <Action.Push
      title="Switch Model"
      icon={Icon.Gear}
      shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
      target={
        <ModelPicker
          profiles={profiles}
          selected={profile.id}
          onSelect={selectProfile}
        />
      }
    />
  );
  const reset = (
    <Action
      title="New Chat"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      onAction={newChat}
    />
  );
  const preferences = (
    <Action
      title="Open Extension Preferences"
      icon={Icon.Gear}
      onAction={openExtensionPreferences}
    />
  );

  const keyError = missingApiKey(profile);
  if (keyError) {
    const usesPreferences = profile.id === PREFERENCES_PROFILE_ID;
    return (
      <Detail
        navigationTitle={title}
        markdown={`# API key needed\n\n${keyError} Nothing was sent to this model.\n\n${usesPreferences ? "Add the key in Extension Preferences" : "Edit this profile in Manage AI Settings"}, then return and choose **Reload Model Settings**. Your input stays in this session; reloading will not send it.`}
        actions={
          <ActionPanel>
            {usesPreferences ? (
              preferences
            ) : (
              <Action.Push
                title="Manage AI Settings"
                icon={Icon.Gear}
                target={<ManageSettings />}
              />
            )}
            <Action
              title="Reload Model Settings"
              icon={Icon.ArrowClockwise}
              onAction={async () => {
                try {
                  const updated = await reloadBlockedProfile(profile);
                  const error = missingApiKey(updated);
                  if (error) throw new Error(error);
                  setProfiles((current) =>
                    current.map((p) => (p.id === updated.id ? updated : p)),
                  );
                } catch (error) {
                  await showFailureToast(error, {
                    title: "Could not reload model settings",
                  });
                }
              }}
            />
            {profiles.length > 1 && modelPicker}
          </ActionPanel>
        }
      />
    );
  }

  if (!latest && !locked) {
    return (
      <MessageComposer
        title={title}
        placeholder={
          context
            ? "Ask about selected text…"
            : intent.instructions
              ? "Enter text to process…"
              : "Ask anything…"
        }
        heading={
          context
            ? "Ask about your selection"
            : (intent.title ?? "Ask anything")
        }
        description={
          intent.notice ??
          (context
            ? previewText(context, 160)
            : `Type a message and press Return. · ${modelName}`)
        }
        draft={draft}
        onDraftChange={setDraft}
        onSubmit={submit}
        extraActions={
          <ActionPanel.Section>
            {modelPicker}
            {(context || intent.title || draft.trim()) && reset}
            {context && (
              <Action.Push
                title="View Selected Text"
                icon={Icon.Document}
                target={<TextDetail title="Selected Text" text={context} />}
              />
            )}
            {preferences}
          </ActionPanel.Section>
        }
      />
    );
  }

  const primary = conversationPrimaryAction({
    running: chat.running,
    replacing,
    latest,
  });
  const continueChat = (
    <Action.Push
      title="Ask Follow-Up"
      icon={Icon.ArrowRight}
      target={
        <FollowUpComposer
          history={chat.turns}
          replacement={replacementOutcome}
          initialText={draft}
          onDraftChange={setDraft}
          onSubmit={submit}
        />
      }
    />
  );
  const retry =
    latest && !locked ? (
      <Action
        title={
          latest.status === "complete"
            ? "Regenerate Response"
            : "Retry Last Message"
        }
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={() => void regenerateLatest(latest.id)}
      />
    ) : null;
  const copy = latest?.answer ? (
    <CopyResponse turn={latest} shortcut={Keyboard.Shortcut.Common.CopyName} />
  ) : null;
  const primaryActions = {
    stop: (
      <Action
        title="Stop Response"
        icon={Icon.Stop}
        onAction={chat.session.stop}
      />
    ),
    cancelReplacement: (
      <Action
        title="Cancel Replacement"
        icon={Icon.Stop}
        onAction={cancelAutomaticReplacement}
      />
    ),
    retry,
    compose: continueChat,
  };

  return (
    <Detail
      key={latest?.id}
      navigationTitle={title}
      isLoading={locked}
      metadata={
        <ChatMetadata
          request={chat.lastRequest}
          activeModel={modelId(profile)}
          stats={chat.stats}
          balance={balance.state}
        />
      }
      markdown={
        latest
          ? conversationMarkdown(chat.turns, replacementOutcome, "newest-first")
          : "_Preparing your request…_"
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {primaryActions[primary]}
            {!locked && preview && (
              <Action.Push
                title="Preview Changes"
                icon={Icon.Eye}
                target={<ChangePreview turn={preview} apply={applyPreview} />}
              />
            )}
            {chat.running && !replacing && (
              <Action
                title="Hide Raycast While Generating"
                icon={Icon.Minimize}
                shortcut={{ modifiers: ["ctrl", "shift"], key: "h" }}
                onAction={reminder.hide}
              />
            )}
            {!locked && primary !== "compose" && continueChat}
            {!replacing && copy}
            {!locked && latest && <PasteResponse turn={latest} />}
            {!locked && primary !== "retry" && retry}
            {!locked && latest && profiles.length > 1 && (
              <Action.Push
                title="Retry with Another Model"
                icon={Icon.ArrowClockwise}
                target={
                  <ModelPicker
                    title="Retry with Another Model"
                    actionTitle="Retry with This Model"
                    profiles={profiles.filter((p) => p.id !== profile.id)}
                    onSelect={(next) => retryWithModel(latest.id, next)}
                  />
                }
              />
            )}
          </ActionPanel.Section>
          {!locked && (
            <ActionPanel.Section title="Conversation">
              <Action.Push
                title="Write Multiline Message"
                icon={Icon.Pencil}
                shortcut={multilineShortcut}
                target={
                  <FollowUpComposer
                    history={chat.turns}
                    replacement={replacementOutcome}
                    initialText={draft}
                    onDraftChange={setDraft}
                    onSubmit={submit}
                    multiline
                  />
                }
              />
              {chat.turns.length > 1 && (
                <Action.Push
                  title="View Full Conversation"
                  icon={Icon.SpeechBubble}
                  target={
                    <TextDetail
                      title="Full Conversation"
                      text={conversationMarkdown(
                        chat.turns,
                        replacementOutcome,
                      )}
                    />
                  }
                />
              )}
              {modelPicker}
              {reset}
              <Action.CopyToClipboard
                title="Copy Conversation"
                content={transcript(chat.turns)}
                concealed
              />
            </ActionPanel.Section>
          )}
          {!locked && latest && (
            <ActionPanel.Section title="Details">
              <Action.Push
                title="View Latest Response"
                icon={Icon.Maximize}
                shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
                target={
                  <ResponseDetail
                    turn={latest}
                    replacement={replacementOutcome}
                  />
                }
              />
              <InspectTurnActions turn={latest} request={chat.lastRequest} />
              {balance.canRefresh && (
                <Action
                  title="Refresh Account Balance"
                  icon={Icon.ArrowClockwise}
                  onAction={balance.refresh}
                />
              )}
              {chat.turns.length > 1 && (
                <Action.Push
                  title="Browse Messages"
                  icon={Icon.List}
                  target={
                    <MessageBrowser
                      turns={chat.turns}
                      replacement={replacementOutcome}
                    />
                  }
                />
              )}
              <Action.Push
                title="View Session Usage"
                icon={Icon.BarChart}
                target={
                  <Detail
                    navigationTitle="Session Usage"
                    markdown={sessionMetrics(chat.stats)}
                  />
                }
              />
              {preferences}
            </ActionPanel.Section>
          )}
        </ActionPanel>
      }
    />
  );
}
