import { join } from "node:path";
import {
  authorKey,
  directConversationId,
  groupConversationId,
  type Attachment,
  type ConversationKey,
  type Quote,
  type Store,
} from "./db.ts";

// Shapes of signal-cli 0.14 JSON (org.asamk.signal.json.*), reduced to the fields we use.
interface JsonMention {
  name?: string | null;
  number?: string | null;
  uuid?: string | null;
  start: number;
  length: number;
}
interface JsonAttachment {
  contentType: string;
  filename?: string | null;
  id?: string | null;
  size?: number | null;
  width?: number | null;
  height?: number | null;
  caption?: string | null;
}
interface JsonDataMessage {
  timestamp: number;
  message?: string | null;
  expiresInSeconds?: number | null;
  isExpirationUpdate?: boolean;
  viewOnce?: boolean;
  reaction?: {
    emoji: string;
    targetAuthorNumber?: string | null;
    targetAuthorUuid?: string | null;
    targetSentTimestamp: number;
    isRemove: boolean;
  };
  quote?: { id: number; authorNumber?: string | null; authorUuid?: string | null; text?: string | null };
  mentions?: JsonMention[];
  attachments?: JsonAttachment[];
  sticker?: unknown;
  remoteDelete?: { targetTimestamp: number };
  groupInfo?: { groupId: string; groupName?: string | null };
}
interface JsonEditMessage {
  targetSentTimestamp: number;
  dataMessage: JsonDataMessage;
}
interface JsonSyncDataMessage extends JsonDataMessage {
  destinationNumber?: string | null;
  destinationUuid?: string | null;
  editMessage?: JsonEditMessage;
}
export interface JsonEnvelope {
  sourceNumber?: string | null;
  sourceUuid?: string | null;
  sourceName?: string | null;
  sourceDevice?: number;
  timestamp: number;
  dataMessage?: JsonDataMessage;
  editMessage?: JsonEditMessage;
  syncMessage?: {
    sentMessage?: JsonSyncDataMessage;
    readMessages?: { senderNumber?: string | null; senderUuid?: string | null; timestamp: number }[];
  };
  receiptMessage?: { isDelivery: boolean; isRead: boolean; isViewed: boolean; timestamps: number[] };
}

export interface IngestResult {
  /** Conversation that received a new incoming (unread) message, if any. */
  newIncoming?: string;
  changed: boolean;
}

/** Replaces the U+FFFC placeholders of mentions with "@Name". */
export function renderMentions(text: string | null | undefined, mentions: JsonMention[] | undefined): string | null {
  if (text == null) return null;
  if (!mentions || mentions.length === 0) return text;
  let out = text;
  for (const m of [...mentions].sort((a, b) => b.start - a.start)) {
    const label = `@${m.name || m.number || "someone"}`;
    out = out.slice(0, m.start) + label + out.slice(m.start + m.length);
  }
  return out;
}

export class Ingester {
  private readonly store: Store;
  private readonly attachmentDir: string;

  constructor(store: Store, signalDataDir: string) {
    this.store = store;
    this.attachmentDir = join(signalDataDir, "attachments");
  }

  attachments(list: JsonAttachment[] | undefined): Attachment[] {
    return (list ?? []).map((a) => ({
      id: a.id ?? null,
      contentType: a.contentType,
      filename: a.filename ?? null,
      size: a.size ?? null,
      width: a.width ?? null,
      height: a.height ?? null,
      caption: a.caption ?? null,
      path: a.id ? join(this.attachmentDir, a.id) : null,
    }));
  }

  private quote(q: JsonDataMessage["quote"]): Quote | null {
    if (!q) return null;
    return {
      timestamp: q.id,
      authorUuid: q.authorUuid ?? null,
      authorNumber: q.authorNumber ?? null,
      text: q.text ?? null,
    };
  }

  handle(env: JsonEnvelope): IngestResult {
    return this.store.tx(() => this.handleInTx(env));
  }

  private handleInTx(env: JsonEnvelope): IngestResult {
    const srcUuid = env.sourceUuid ?? null;
    const srcNumber = env.sourceNumber ?? null;
    if (srcUuid || srcNumber) this.store.rememberName(srcUuid, srcNumber, env.sourceName ?? null);

    if (env.dataMessage) {
      const dm = env.dataMessage;
      const conv = dm.groupInfo
        ? this.groupConv(dm.groupInfo)
        : {
            id: directConversationId(srcUuid, srcNumber),
            type: "direct" as const,
            peerUuid: srcUuid,
            peerNumber: srcNumber,
            fallbackName: env.sourceName,
          };
      const isNew = this.applyData(conv, dm, srcUuid, srcNumber, false);
      return { changed: true, newIncoming: isNew ? conv.id : undefined };
    }

    if (env.editMessage) {
      const em = env.editMessage;
      this.store.applyEdit(
        srcUuid,
        srcNumber,
        em.targetSentTimestamp,
        renderMentions(em.dataMessage.message, em.dataMessage.mentions),
        this.attachments(em.dataMessage.attachments),
      );
      return { changed: true };
    }

    const sync = env.syncMessage;
    if (sync?.sentMessage) {
      const sm = sync.sentMessage;
      const selfUuid = this.store.selfUuid;
      const selfNumber = this.store.selfNumber;
      if (sm.editMessage) {
        const em = sm.editMessage;
        this.store.applyEdit(
          selfUuid,
          selfNumber,
          em.targetSentTimestamp,
          renderMentions(em.dataMessage.message, em.dataMessage.mentions),
          this.attachments(em.dataMessage.attachments),
        );
        return { changed: true };
      }
      let conv: ConversationKey;
      if (sm.groupInfo) conv = this.groupConv(sm.groupInfo);
      else if (sm.destinationUuid || sm.destinationNumber)
        conv = {
          id: directConversationId(sm.destinationUuid, sm.destinationNumber),
          type: "direct",
          peerUuid: sm.destinationUuid,
          peerNumber: sm.destinationNumber,
        };
      else return { changed: false };
      this.applyData(conv, sm, selfUuid, selfNumber, true);
      return { changed: true };
    }

    if (sync?.readMessages) {
      for (const r of sync.readMessages)
        this.store.markReadUpTo(r.senderUuid ?? null, r.senderNumber ?? null, r.timestamp);
      return { changed: true };
    }

    if (env.receiptMessage) {
      const rm = env.receiptMessage;
      const status = rm.isViewed ? "viewed" : rm.isRead ? "read" : rm.isDelivery ? "delivered" : undefined;
      if (status) this.store.applyReceipt(rm.timestamps, status);
      return { changed: !!status };
    }

    return { changed: false };
  }

  private groupConv(g: { groupId: string; groupName?: string | null }): ConversationKey {
    this.store.rememberGroupName(g.groupId, g.groupName ?? null);
    return { id: groupConversationId(g.groupId), type: "group", groupId: g.groupId, fallbackName: g.groupName };
  }

  /** Applies a data message; returns true when a new visible message was stored. */
  private applyData(
    conv: ConversationKey,
    dm: JsonDataMessage,
    authorUuid: string | null,
    authorNumber: string | null,
    outgoing: boolean,
  ): boolean {
    if (dm.reaction) {
      const r = dm.reaction;
      this.store.setReaction(
        {
          authorUuid: r.targetAuthorUuid ?? null,
          authorNumber: r.targetAuthorNumber ?? null,
          sentAt: r.targetSentTimestamp,
        },
        authorKey(authorUuid, authorNumber),
        r.emoji,
        r.isRemove,
      );
      return false;
    }
    if (dm.remoteDelete) {
      this.store.markDeleted(authorUuid, authorNumber, dm.remoteDelete.targetTimestamp);
      return false;
    }
    if (dm.isExpirationUpdate) return false;

    const attachments = this.attachments(dm.attachments);
    const body = renderMentions(dm.message, dm.mentions);
    const hasContent = (body !== null && body.length > 0) || attachments.length > 0 || !!dm.sticker || dm.viewOnce;
    if (!hasContent) return false;

    this.store.upsertConversation(conv);
    return this.store.insertMessage({
      conversationId: conv.id,
      authorUuid,
      authorNumber,
      sentAt: dm.timestamp,
      outgoing,
      body: dm.viewOnce ? "View-once media (open it on your phone)" : body,
      quote: this.quote(dm.quote),
      attachments: dm.viewOnce ? [] : attachments,
      sticker: !!dm.sticker,
      expiresIn: dm.expiresInSeconds ?? 0,
      read: outgoing,
    });
  }
}
