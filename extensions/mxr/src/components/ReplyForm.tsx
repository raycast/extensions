import {
  Action,
  ActionPanel,
  Alert,
  open,
  Form,
  Icon,
  Toast,
  confirmAlert,
  getPreferenceValues,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  type ReplyDraft,
  type ReplyKind,
  assistReply,
  composeModelChoices,
  cancelScheduled,
  checkSafety,
  discardReply,
  saveForWeb,
  scheduleReply,
  sendReply,
  startReply,
  writeBody,
} from "../bridge/compose";
import type { ComposeAssistProposal, SafetyReport } from "../bridge/types";
import { getReplySource } from "../bridge/mail";
import { joinTextRegion, splitTextRegion } from "../shared/features/compose/assist/textRegion";
import { ComposeProof } from "./ComposeProof";
import { writeSideBySide } from "./sideBySide";
import { ReplyDetails, ReplyPreview } from "./ReplyPreview";
import { changeReplyText, openReplyText, type ReplyText } from "./replyText";
import { OwnedRequestGate, hasUnfilledGap, proposalStillOwnsReply, shouldDiscardReply } from "./proposalLifecycle";
import { message } from "./previewed";
import { useWebBase, web } from "./web";
import { keyFor } from "./keys";

const UNDO_SECONDS = 10;
const RESTORE_FOCUS_MS = 50;

interface Props {
  threadId: string;
  messageId: string;
  kind?: ReplyKind;
  to: string;
  onSent?: () => void;
}

export function ReplyForm(props: Props) {
  const [attempt, setAttempt] = useState(0);
  return (
    <ReplyEditor
      key={JSON.stringify([props.threadId, props.messageId, props.kind, attempt])}
      {...props}
      retry={() => setAttempt((value) => value + 1)}
    />
  );
}

function ReplyEditor({ threadId, messageId, kind = "reply", to, onSent, retry }: Props & { retry: () => void }) {
  const { pop, push } = useNavigation();
  const webBase = useWebBase();
  const [draft, setDraft] = useState<ReplyDraft>();
  const [writing, setWriting] = useState(false);
  const panelOpen = useRef(false);
  const choseEditor = useRef(false);
  const [reply, setReply] = useState(() => openReplyText(""));
  const [error, setError] = useState<string>();
  const editor = useRef<Form.TextArea>(null);
  const [bodyError, setBodyError] = useState<string>();
  const original = usePromise(getReplySource, [threadId, messageId], { onError: () => undefined });
  const { data: modelChoices = [] } = usePromise(composeModelChoices);
  const selectedModel = useRef<string | undefined>(undefined);
  const current = useRef<ReplyDraft>(undefined);
  const formGeneration = useRef(0);
  const latestBody = useRef("");
  const submissions = useRef(new OwnedRequestGate());
  const closed = useRef(false);
  const handedOver = useRef(false);
  const keepDraft = useRef(false);
  const proposalOpen = useRef(false);
  const assistRequests = useRef(new OwnedRequestGate());

  const restoreFocus = () => {
    setTimeout(() => editor.current?.focus(), RESTORE_FOCUS_MS);
  };

  const editBody = (text: ReplyText) => {
    latestBody.current = text.body;
    setBodyError(undefined);
    setReply(text);
  };

  const discardIfAbandoned = () => {
    const open = current.current;
    if (open && shouldDiscardReply(handedOver.current || keepDraft.current, proposalOpen.current)) {
      void discardReply(open).catch(() => undefined);
    }
  };

  useEffect(() => {
    const form = ++formGeneration.current;
    selectedModel.current = undefined;
    closed.current = false;
    startReply(messageId, kind)
      .then((opened) => {
        if (closed.current || formGeneration.current !== form) {
          void discardReply(opened).catch(() => undefined);
          return;
        }
        current.current = opened;
        setDraft(opened);
        editBody(openReplyText(opened.session.bodyMarkdown));
      })
      .catch((failure) => {
        if (!closed.current && formGeneration.current === form) setError(message(failure));
      });
    return () => {
      closed.current = true;
      formGeneration.current += 1;
      const submissionInFlight = submissions.current.isRunning;
      submissions.current.cancel();
      assistRequests.current.cancel();
      if (submissionInFlight) keepDraft.current = true;
      if (!submissionInFlight && !panelOpen.current) discardIfAbandoned();
      proposalOpen.current = false;
      current.current = undefined;
    };
  }, [messageId, kind]);

  const source = draft && original.data?.row.account_id === draft.session.accountId ? original.data : undefined;

  async function openPanel() {
    const owner = current.current;
    if (
      !owner ||
      closed.current ||
      panelOpen.current ||
      submissions.current.isRunning ||
      assistRequests.current.isRunning ||
      proposalOpen.current
    )
      return;
    choseEditor.current = true;
    panelOpen.current = true;
    setWriting(true);
    const before = latestBody.current;
    const stillOpen = () => !closed.current && current.current === owner;
    try {
      const result = await writeSideBySide(owner.session.frontmatter, kind, before, source);
      if (!stillOpen()) {
        if (result.body.trim()) {
          await saveForWeb(await writeBody(owner, result.body));
          await showToast({ style: Toast.Style.Success, title: "Saved reply to Drafts" });
        } else {
          await discardReply(owner);
        }
        return;
      }
      editBody(openReplyText(result.body));
      panelOpen.current = false;
      setWriting(false);
      if (result.send) await submit();
    } catch {
      if (!stillOpen()) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Could not keep the reply in Drafts",
        });
        return;
      }
      await showToast({
        style: Toast.Style.Failure,
        title: "Side-by-side editor unavailable",
        message: "Keep writing in Raycast.",
      });
    } finally {
      panelOpen.current = false;
      if (stillOpen()) {
        setWriting(false);
        restoreFocus();
      }
    }
  }

  const openPreferredEditor = useEffectEvent(() => {
    if (choseEditor.current || !draft || latestBody.current !== draft.session.bodyMarkdown) return;
    choseEditor.current = true;
    if (getPreferenceValues<Preferences>().replyEditor !== "form") void openPanel();
  });

  useEffect(() => {
    if (draft && !original.isLoading) openPreferredEditor();
  }, [draft, original.isLoading]);

  async function saveShownBody(
    expectedOwner?: ReplyDraft,
    stillOwned: () => boolean = () => true,
  ): Promise<{ written: ReplyDraft; text: string } | undefined> {
    const open = current.current;
    if (!open || (expectedOwner && open !== expectedOwner)) return undefined;
    const text = latestBody.current;
    const written = await writeBody(open, text);
    if ((expectedOwner && current.current !== expectedOwner) || !stillOwned()) return undefined;
    current.current = written;
    setDraft(written);
    return { written, text };
  }

  function validateReply(expected: string) {
    if (!latestBody.current.trim()) {
      setBodyError("Write a reply before sending.");
      return false;
    }
    if (latestBody.current !== expected) {
      setBodyError("The reply changed. Send again to check your edits.");
      return false;
    }
    setBodyError(undefined);
    return true;
  }

  async function submit() {
    if (
      !current.current ||
      panelOpen.current ||
      submissions.current.isRunning ||
      assistRequests.current.isRunning ||
      proposalOpen.current
    )
      return;
    const submittedText = latestBody.current;
    if (!validateReply(submittedText)) return;
    const submission = submissions.current.begin();
    if (submission === undefined) return;
    const owner = current.current;
    let toast: Toast | undefined;
    try {
      toast = await showToast({ style: Toast.Style.Animated, title: "Checking the reply…" });
      if (!submissions.current.isCurrent(submission) || closed.current || !validateReply(submittedText)) {
        await toast.hide();
        return;
      }
      const saved = await saveShownBody(owner, () => submissions.current.isCurrent(submission) && !closed.current);
      if (!submissions.current.isCurrent(submission) || closed.current) return;
      if (!saved) return;
      const report = await checkSafety(saved.written);
      if (!submissions.current.isCurrent(submission) || closed.current) return;
      await toast.hide();
      if (hasUnfilledGap(report)) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Fill in every gap before sending",
          message: report.issues.find((issue) => issue.code === "unfilled_gap")?.message,
        });
        return;
      }
      const confirmed = await confirmIssues(report);
      if (!submissions.current.isCurrent(submission) || closed.current || !confirmed) return;
      if (!validateReply(saved.text)) return;
      if (report.allowed) {
        await scheduleWithUndo(saved.written);
      } else {
        const override = report.issues.find((issue) => issue.override_token)?.override_token;
        if (!override) {
          await showToast({
            style: Toast.Style.Failure,
            title: "mxr blocked this reply",
            message: report.issues.map((issue) => issue.message).join(" "),
          });
          return;
        }
        if (!submissions.current.isCurrent(submission) || closed.current) return;
        await sendReply(saved.written, override);
        handedOver.current = true;
        await showToast({ style: Toast.Style.Success, title: "Sent (no undo for an override)" });
      }
      if (submissions.current.isCurrent(submission)) onSent?.();
      if (submissions.current.isCurrent(submission) && !closed.current) pop();
    } catch (failure) {
      if (submissions.current.isCurrent(submission) && !closed.current) {
        await showFailureToast(failure, { title: "Reply not sent" });
      }
    } finally {
      submissions.current.finish(submission);
      if (closed.current) discardIfAbandoned();
    }
  }

  async function scheduleWithUndo(written: ReplyDraft) {
    const draftId = await scheduleReply(written, new Date(Date.now() + UNDO_SECONDS * 1000));
    handedOver.current = true;
    await showToast({
      style: Toast.Style.Success,
      title: `Reply queued with a ${UNDO_SECONDS}-second delay`,
      primaryAction: {
        title: "Undo Send",
        shortcut: keyFor("mail.undo"),
        onAction: async (shown) => {
          shown.style = Toast.Style.Animated;
          shown.title = "Stopping…";
          try {
            await cancelScheduled(draftId);
            shown.style = Toast.Style.Success;
            shown.title = "Not sent; kept as a draft in mxr";
          } catch (failure) {
            shown.style = Toast.Style.Failure;
            shown.title = "Too late to stop it";
            shown.message = message(failure);
          }
        },
      },
    });
  }

  async function draftForMe(model?: string) {
    const owner = current.current;
    if (
      !owner ||
      panelOpen.current ||
      submissions.current.isRunning ||
      assistRequests.current.isRunning ||
      proposalOpen.current ||
      closed.current
    )
      return;
    const baseline = latestBody.current;
    selectedModel.current = model;
    const region = splitTextRegion(baseline);
    const request = assistRequests.current.begin();
    if (request === undefined) return;
    const workspaceKey = JSON.stringify(owner.workspace);
    let toast: Toast | undefined;
    try {
      toast = await showToast({
        style: Toast.Style.Animated,
        title: "Preparing a writing proof…",
      });
      const proposal = await assistReply(owner, messageId, kind, region.text, { model });
      if (!assistRequests.current.isCurrent(request) || closed.current) {
        await toast.hide();
        return;
      }
      if (latestBody.current !== baseline) {
        toast.style = Toast.Style.Failure;
        toast.title = "The reply changed while the proof was prepared";
        toast.message = "Draft again to review the text now in the form.";
        return;
      }
      if (
        !proposalStillOwnsReply({
          closed: closed.current,
          currentDraft: current.current,
          owner,
          currentWorkspace: current.current ? JSON.stringify(current.current.workspace) : "",
          workspace: workspaceKey,
          currentBody: latestBody.current,
          baseline,
        })
      ) {
        await toast.hide();
        return;
      }
      selectedModel.current =
        model ??
        (modelChoices.some((choice) => choice.id === proposal.provenance.model)
          ? proposal.provenance.model
          : undefined);
      await toast.hide();
      proposalOpen.current = true;
      push(
        <ComposeProof
          proposal={proposal}
          onAccept={(accepted) => {
            if (
              !proposalStillOwnsReply({
                closed: closed.current,
                currentDraft: current.current,
                owner,
                currentWorkspace: current.current ? JSON.stringify(current.current.workspace) : "",
                workspace: workspaceKey,
                currentBody: latestBody.current,
                baseline,
              })
            ) {
              void showToast({
                style: Toast.Style.Failure,
                title: "The reply changed",
                message: "Keep your text and prepare a new proof before accepting.",
              });
              return;
            }
            const { body } = joinTextRegion(region, accepted.text);
            editBody({ field: body, body });
            proposalOpen.current = false;
            assistRequests.current.cancel();
            pop();
          }}
          onKeepMine={() => {
            proposalOpen.current = false;
            assistRequests.current.cancel();
            pop();
          }}
          onRevisionPop={() => {
            assistRequests.current.cancel();
          }}
          onRetry={(shown) =>
            requestAgain(owner, baseline, region, workspaceKey, shown.action, {
              model: selectedModel.current,
            })
          }
          modelChoices={modelChoices}
          onRetryModel={(shown, model) => requestAgain(owner, baseline, region, workspaceKey, shown.action, { model })}
          onRevise={(shown, instruction) =>
            requestAgain(owner, baseline, region, workspaceKey, shown.action, {
              revise: shown.proposal_id,
              instruction,
              model: selectedModel.current,
            })
          }
        />,
        () => {
          proposalOpen.current = false;
          assistRequests.current.cancel();
          restoreFocus();
        },
      );
    } catch (failure) {
      if (toast && assistRequests.current.isCurrent(request) && !closed.current) {
        toast.style = Toast.Style.Failure;
        toast.title = "No writing proof";
        toast.message = message(failure);
      } else if (toast) {
        await toast.hide();
      }
    } finally {
      assistRequests.current.finish(request);
    }
  }

  async function requestAgain(
    owner: ReplyDraft,
    baseline: string,
    region: ReturnType<typeof splitTextRegion>,
    workspaceKey: string,
    action: ComposeAssistProposal["action"],
    options: { revise?: string; instruction?: string; model?: string } | undefined = undefined,
  ): Promise<ComposeAssistProposal | undefined> {
    if (submissions.current.isRunning || closed.current) return undefined;
    const request = assistRequests.current.begin();
    if (request === undefined) return undefined;
    try {
      const requestedModel = options && Object.hasOwn(options, "model") ? options.model : selectedModel.current;
      const proposal = await assistReply(owner, messageId, kind, region.text, {
        action,
        model: requestedModel,
        ...(options ?? {}),
      });
      if (!assistRequests.current.isCurrent(request) || closed.current) {
        return undefined;
      }
      if (
        !proposalStillOwnsReply({
          closed: closed.current,
          currentDraft: current.current,
          owner,
          currentWorkspace: current.current ? JSON.stringify(current.current.workspace) : "",
          workspace: workspaceKey,
          currentBody: latestBody.current,
          baseline,
        })
      ) {
        await showToast({
          style: Toast.Style.Failure,
          title: "The reply changed",
          message: "The new proof was not shown. Prepare a proof for the text now in the form.",
        });
        return undefined;
      }
      selectedModel.current =
        requestedModel ??
        (modelChoices.some((choice) => choice.id === proposal.provenance.model)
          ? proposal.provenance.model
          : undefined);
      return proposal;
    } finally {
      assistRequests.current.finish(request);
    }
  }

  async function openInMxr() {
    if (
      !webBase ||
      panelOpen.current ||
      submissions.current.isRunning ||
      assistRequests.current.isRunning ||
      proposalOpen.current ||
      closed.current
    )
      return;
    const submission = submissions.current.begin();
    if (submission === undefined) return;
    const owner = current.current;
    if (!owner) {
      submissions.current.finish(submission);
      return;
    }
    let toast: Toast | undefined;
    try {
      toast = await showToast({ style: Toast.Style.Animated, title: "Opening in mxr…" });
      const saved = await saveShownBody(owner, () => submissions.current.isCurrent(submission) && !closed.current);
      if (!submissions.current.isCurrent(submission) || closed.current) return;
      if (!saved) return;
      const draftId = await saveForWeb(saved.written);
      handedOver.current = true;
      if (!submissions.current.isCurrent(submission) || closed.current) return;
      await open(`${webBase}${web.draft(draftId)}`);
      await toast.hide();
      if (submissions.current.isCurrent(submission) && !closed.current) pop();
    } catch (failure) {
      if (toast && submissions.current.isCurrent(submission) && !closed.current) {
        toast.style = Toast.Style.Failure;
        toast.title = "Could not open the reply in mxr";
        toast.message = message(failure);
      } else if (toast) {
        await toast.hide();
      }
    } finally {
      submissions.current.finish(submission);
      if (closed.current) discardIfAbandoned();
    }
  }

  const title = kind === "reply_all" ? "Reply All" : `Reply to ${to}`;
  if (!draft) {
    return (
      <Form
        navigationTitle={title}
        isLoading={!error}
        actions={
          error ? (
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={retry} />
            </ActionPanel>
          ) : undefined
        }
      >
        <Form.Description title={error ? "Could not open reply" : undefined} text={error || "Opening reply…"} />
      </Form>
    );
  }
  const { frontmatter } = draft.session;
  if (writing) {
    return (
      <Form navigationTitle={title}>
        <Form.Description title="Reply" text="Writing side by side. Press Esc in the editor to return here." />
      </Form>
    );
  }
  return (
    <Form
      navigationTitle={title}
      searchBarAccessory={<Form.LinkAccessory text="Reply Guide" target="https://mxr.sh/guides/raycast/#reply" />}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={kind === "reply_all" ? "Send Reply to All" : "Send Reply"}
            icon={Icon.Envelope}
            onSubmit={submit}
          />
          <Action
            title="Write Side by Side"
            icon={Icon.AppWindowSidebarLeft}
            shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
            onAction={openPanel}
          />
          <Action.Push
            title="Preview Reply"
            icon={Icon.Eye}
            shortcut={keyFor("raycast.reading-pane")}
            target={<ReplyPreview fields={frontmatter} text={reply.body} source={source} />}
            onPop={restoreFocus}
          />
          {!source && !original.isLoading && (
            <Action title="Reload Original Message" icon={Icon.ArrowClockwise} onAction={() => original.revalidate()} />
          )}
          <ActionPanel.Submenu title="Draft for Me" icon={Icon.Pencil}>
            <Action title="Use Default Model" icon={Icon.Gear} onAction={() => draftForMe()} />
            {modelChoices.map((choice) => {
              return (
                <Action
                  key={choice.id}
                  icon={choice.cloud ? Icon.Cloud : Icon.Desktop}
                  title={`${choice.label}${choice.cloud ? " · cloud" : " · this Mac"} · ${choice.sees}`}
                  onAction={() =>
                    choice.available
                      ? draftForMe(choice.id)
                      : void showToast({
                          style: Toast.Style.Failure,
                          title: choice.unavailable_reason ?? "Model unavailable",
                        })
                  }
                />
              );
            })}
          </ActionPanel.Submenu>
          {webBase && (
            <Action title="Open in mxr" icon={Icon.Globe} shortcut={keyFor("list.open")} onAction={openInMxr} />
          )}
        </ActionPanel>
      }
    >
      <Form.TextArea
        ref={editor}
        id="body"
        title="Reply"
        info="Use **bold** or *italic* for emphasis. Press ⌘D to preview your reply."
        placeholder={kind === "reply_all" ? "Reply to everyone…" : "Write your reply…"}
        error={bodyError}
        value={reply.field}
        onChange={(field) => editBody(changeReplyText(reply, field))}
        enableMarkdown
        autoFocus
      />
      <ReplyDetails fields={frontmatter} source={source} loading={original.isLoading} />
    </Form>
  );
}

async function confirmIssues(report: SafetyReport): Promise<boolean> {
  if (report.issues.length === 0) return true;
  const blocked = !report.allowed;
  return confirmAlert({
    title: blocked ? "mxr would block this reply" : "Before you send",
    message: report.issues.map((issue) => `• ${issue.message}${issue.detail ? ` (${issue.detail})` : ""}`).join("\n"),
    primaryAction: {
      title: blocked ? "Send Anyway" : "Send",
      style: blocked ? Alert.ActionStyle.Destructive : Alert.ActionStyle.Default,
    },
  });
}
