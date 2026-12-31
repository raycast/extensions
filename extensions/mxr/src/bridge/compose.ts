import { bridge } from "./client";
import type {
  ComposeAssistAction,
  ComposeAssistProposal,
  ComposeAssistRequest,
  ComposeSession,
  SafetyReport,
  Workspace,
  ComposeModelChoice,
} from "./types";

export type ReplyKind = "reply" | "reply_all";

export interface ReplyDraft {
  session: ComposeSession;
  workspace: Workspace;
}

export async function composeModelChoices(): Promise<ComposeModelChoice[]> {
  const response = await bridge((mxr) => mxr.get("/api/v1/mail/compose/models"));
  return response.models.choices;
}

async function workspace(): Promise<Workspace> {
  const result = await bridge((mxr) => mxr.get("/api/v1/mail/archive-operations/workspace"));
  if (!result?.workspace?.workspace_id) {
    throw new Error("This mxr daemon cannot open private compose work; upgrade mxr.");
  }
  return result.workspace;
}

export async function startReply(messageId: string, kind: ReplyKind): Promise<ReplyDraft> {
  const binding = await workspace();
  const { session } = await bridge((mxr) =>
    mxr.post("/api/v1/mail/compose/session", {
      body: { kind, message_id: messageId },
      workspace: binding,
    }),
  );
  return { session, workspace: binding };
}

export async function assistReply(
  draft: ReplyDraft,
  messageId: string,
  kind: ReplyKind,
  text: string,
  options: {
    action?: ComposeAssistAction;
    revise?: string;
    instruction?: string;
    model?: string;
  } = {},
): Promise<ComposeAssistProposal> {
  const body: ComposeAssistRequest = {
    draft: { kind: "reply", message_id: messageId, all: kind === "reply_all" },
    text,
  };
  if (options.action) body.action = options.action;
  if (options.revise) body.revise = options.revise;
  if (options.instruction) body.instruction = options.instruction;
  if (options.model) body.model = options.model;
  const { proposal } = await bridge((mxr) =>
    mxr.post("/api/v1/mail/compose/assist", { body, workspace: draft.workspace }),
  );
  return proposal;
}

export async function writeBody(draft: ReplyDraft, body: string): Promise<ReplyDraft> {
  const { frontmatter } = draft.session;
  const { session } = await bridge((mxr) =>
    mxr.post("/api/v1/mail/compose/session/update", {
      body: {
        draft_path: draft.session.draftPath,
        account_id: draft.session.accountId,
        to: frontmatter.to,
        cc: frontmatter.cc ?? "",
        bcc: frontmatter.bcc ?? "",
        subject: frontmatter.subject,
        from: frontmatter.from,
        attach: frontmatter.attach,
        body,
        expected_revision: draft.session.revision,
      },
      workspace: draft.workspace,
    }),
  );
  return { ...draft, session };
}

export async function checkSafety(draft: ReplyDraft): Promise<SafetyReport> {
  const { report } = await bridge((mxr) =>
    mxr.post("/api/v1/mail/compose/session/safety-check", {
      body: {
        draft_path: draft.session.draftPath,
        account_id: accountOf(draft),
        expected_revision: draft.session.revision,
      },
      workspace: draft.workspace,
    }),
  );
  return report;
}

export async function sendReply(draft: ReplyDraft, overrideToken?: string): Promise<void> {
  await bridge((mxr) =>
    mxr.post("/api/v1/mail/compose/session/send", {
      body: {
        draft_path: draft.session.draftPath,
        account_id: accountOf(draft),
        expected_revision: draft.session.revision,
        operation_id: crypto.randomUUID(),
        ...(overrideToken ? { override_safety_token: overrideToken } : {}),
      },
      workspace: draft.workspace,
    }),
  );
}

export async function scheduleReply(draft: ReplyDraft, sendAt: Date): Promise<string> {
  const result = await bridge((mxr) =>
    mxr.post("/api/v1/mail/compose/session/schedule", {
      body: {
        draft_path: draft.session.draftPath,
        account_id: accountOf(draft),
        expected_revision: draft.session.revision,
        send_at: sendAt.toISOString(),
      },
      workspace: draft.workspace,
    }),
  );
  if (!result.draft_id) throw new Error("mxr scheduled the reply but did not return its draft.");
  return result.draft_id;
}

export async function cancelScheduled(draft: ReplyDraft, draftId: string): Promise<void> {
  await bridge((mxr) =>
    mxr.del("/api/v1/mail/scheduled-sends/{draft_id}", {
      params: { path: { draft_id: draftId } },
      workspace: draft.workspace,
    }),
  );
}

export async function saveForWeb(draft: ReplyDraft): Promise<string> {
  const result = await bridge((mxr) =>
    mxr.post("/api/v1/mail/compose/session/save", {
      body: {
        draft_path: draft.session.draftPath,
        account_id: accountOf(draft),
        save_to_server: false,
        expected_revision: draft.session.revision,
        draft_id: draft.session.draftId ?? undefined,
      },
      workspace: draft.workspace,
    }),
  );
  if (!result.draft_id) throw new Error("mxr saved the reply but did not return its draft.");
  return result.draft_id;
}

export async function discardReply(draft: ReplyDraft): Promise<void> {
  await bridge((mxr) =>
    mxr.post("/api/v1/mail/compose/session/discard", {
      body: { draft_path: draft.session.draftPath, expected_revision: draft.session.revision },
      workspace: draft.workspace,
    }),
  );
}

export async function suggestBody(threadId: string, instruction: string): Promise<string> {
  const suggestion = await bridge((mxr) =>
    mxr.post("/api/v1/mail/drafts/compose", { body: { instruction, thread_id: threadId } }),
  );
  return suggestion.body;
}

function accountOf(draft: ReplyDraft): string {
  const account = draft.session.accountId;
  if (!account) throw new Error("mxr did not say which account this reply sends from.");
  return account;
}
