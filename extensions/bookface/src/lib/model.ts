import { link } from "@chrismessina/raycast-markdown-kit";
import { Color, type Image, type List } from "@raycast/api";
import { createDeeplink } from "@raycast/utils";
import { companyUrl, statusTag, userUrl } from "./format";

// What a record is. Rich and typed results of the same record share a kind and
// an id, which is what the session cache and the remembered Details choice key on.
export type RecordKind =
  | "user"
  | "company"
  | "school"
  | "post"
  | "comment"
  | "deal"
  | "employer"
  | "startup_library"
  | "knowledge_base"
  | "staff";

// A pointer to another person or company, followed with a "View <name>" action.
export type RecordRef = { kind: "user" | "company"; id: number; name: string; url: string };

export type Meta =
  | { type: "label"; title: string; text: string }
  | { type: "link"; title: string; text: string; url: string }
  | { type: "tags"; title: string; tags: { text: string; color?: Color }[] };

// Everything a view needs to show one record. The markdown carries the title
// and prose; `metadata` carries the facts. Nothing appears in both.
export type RecordModel = {
  kind: RecordKind;
  id: number;
  title: string;
  url: string;
  icon: Image.ImageLike;
  viewTitle: string;
  markdown: string;
  metadata: Meta[];
  related: RecordRef[];
  // YC partners by first name; "View Gustaf" resolves them via the staff search.
  partners?: string[];
  copies: { title: string; content: string }[];
  subtitle?: string;
  accessories: List.Item.Accessory[];
  // The person or company this record is. A staff row's ref is the user it
  // points to, whose profile opens in its place.
  ref?: RecordRef;
};

export const modelKey = (m: Pick<RecordModel, "kind" | "id">) => `${m.kind}-${m.id}`;

// One remembered Details choice per kind of record. Comments read like posts,
// and Knowledge Base articles like Startup Library ones.
export function detailsGroup(kind: RecordKind): RecordKind {
  if (kind === "comment") return "post";
  if (kind === "knowledge_base") return "startup_library";
  return kind;
}

export function label(title: string, text: string | null | undefined): Meta[] {
  return text && text.trim() ? [{ type: "label", title, text }] : [];
}

export function linkMeta(title: string, text: string, url: string): Meta[] {
  return [{ type: "link", title, text, url }];
}

export function batchMeta(batches: string[]): Meta[] {
  return batches.length
    ? [{ type: "tags", title: "Batch", tags: batches.map((b) => ({ text: b, color: Color.Orange })) }]
    : [];
}

export function batchTag(batch: string | undefined): List.Item.Accessory[] {
  return batch ? [{ tag: { value: batch, color: Color.Orange } }] : [];
}

export function statusMeta(status: string | undefined): Meta[] {
  return status ? [{ type: "tags", title: "Status", tags: [statusTag(status)] }] : [];
}

// Links that open a record inside this extension. A metadata link can only
// open a URL, so it goes through a deeplink back into Search YC, which renders
// the record named in its launch context.
export type SearchLaunchContext = { recordRef?: RecordRef; partner?: string };

export function recordDeeplink(ref: RecordRef): string {
  return createDeeplink({ command: "search", context: { recordRef: ref } satisfies SearchLaunchContext });
}

export function partnerDeeplink(name: string): string {
  return createDeeplink({ command: "search", context: { partner: name } satisfies SearchLaunchContext });
}

// yc names a YC partner by first name ("Gustaf"). One link row per partner.
export function partnerMeta(partners: string[]): Meta[] {
  return partners.flatMap((name) => linkMeta("Partner", name, partnerDeeplink(name)));
}

const MAX_NAME_LENGTH = 200;
const cleanName = (value: unknown) =>
  typeof value === "string" && value.trim() && value.length <= MAX_NAME_LENGTH ? value.trim() : undefined;

// A deeplink can come from anywhere, not only our own metadata links, so its
// context is checked before use: a known kind, a positive integer id, a short
// name. The URL is rebuilt from the id, never taken from the link.
export function parseLaunchContext(value: unknown): SearchLaunchContext | undefined {
  if (!value || typeof value !== "object") return undefined;
  const { recordRef, partner } = value as Record<string, unknown>;
  if (recordRef && typeof recordRef === "object") {
    const { kind, id, name } = recordRef as Record<string, unknown>;
    const cleaned = cleanName(name);
    if ((kind === "user" || kind === "company") && Number.isSafeInteger(id) && (id as number) > 0 && cleaned) {
      const url = kind === "user" ? userUrl(id as number) : companyUrl(id as number);
      return { recordRef: { kind, id: id as number, name: cleaned, url } };
    }
    return undefined;
  }
  const partnerName = cleanName(partner);
  return partnerName ? { partner: partnerName } : undefined;
}

// Raycast's markdown doesn't open raycast:// deeplinks (tested 2026-12-09:
// clicking one in a pushed Detail did nothing), so names in prose link to
// Bookface; the "View …" actions and the metadata rows stay in Raycast.
export function recordMarkdownLink(ref: RecordRef): string {
  return link(ref.name, ref.url);
}

// The Copy Markdown Link action's text, escaped for pasting outside Raycast.
export function recordClipboardLink(model: Pick<RecordModel, "title" | "url">): string {
  return link(model.title, model.url, { for: "clipboard" });
}
