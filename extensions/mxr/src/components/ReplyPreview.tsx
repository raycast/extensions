import { Action, ActionPanel, Detail, Form, Icon, useNavigation } from "@raycast/api";
import type { ReplySource } from "../bridge/mail";
import type { ComposeSession } from "../bridge/types";
import { bodyMarkdown, inline } from "./body";
import { senderFace } from "./faces";
import { keyFor } from "./keys";
import { escapeLine } from "./markdown";
import { fullDate } from "./time";

const EXCERPT_LENGTH = 120;

interface ReplyContext {
  fields: ComposeSession["frontmatter"];
  source?: ReplySource;
}

function excerpt(source: ReplySource | undefined, loading: boolean): string {
  if (!source) return loading ? "Loading message…" : "Message unavailable";
  const { row, body } = source;
  const text = (row.snippet.trim() || body?.text_plain || "").replace(/\s+/g, " ").trim();
  if (!text) return "No preview text";
  const chars = Array.from(text.slice(0, 2 * EXCERPT_LENGTH + 1));
  if (chars.length <= EXCERPT_LENGTH) return `“${text}”`;
  return `“${chars
    .slice(0, EXCERPT_LENGTH - 1)
    .join("")
    .trimEnd()}…”`;
}

export function ReplyDetails({ fields, source, loading }: ReplyContext & { loading: boolean }) {
  return (
    <>
      <Form.Description title="To" text={`${fields.to} · From ${fields.from}`} />
      {fields.cc && <Form.Description title="Cc" text={fields.cc} />}
      {fields.bcc && <Form.Description title="Bcc" text={fields.bcc} />}
      <Form.Description
        title="Original"
        text={`${fields.subject || "(no subject)"}\u2003·\u2003⌘D Preview\u2028${excerpt(source, loading)}`}
      />
    </>
  );
}

function original({ row, body }: ReplySource) {
  const text = body
    ? bodyMarkdown(body)
    : [inline(row.snippet), "*Only the preview is available on this Mac.*"].join("\n\n");
  const attachments = body?.attachments.map((file) => inline(file.filename)).join(", ");
  return [
    "---",
    "### Original message",
    `**${inline(row.sender)}** · ${fullDate(row.date)}`,
    text,
    attachments && `**Attachments:** ${attachments}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

function replyLine(line: string): string {
  return escapeLine(line).replace(/\\+\*?/g, (token) =>
    token.endsWith("*") ? token.slice(1).replaceAll("\\\\", "\\") : token,
  );
}

export function ReplyPreview({ fields, text, source }: ReplyContext & { text: string }) {
  const { pop } = useNavigation();
  const reply = text.split("\n").map(replyLine).join("  \n");
  return (
    <Detail
      navigationTitle="Reply Preview"
      markdown={[
        `# ${inline(fields.subject) || "(no subject)"}`,
        text.trim() ? reply : "*Your reply is empty.*",
        source && original(source),
      ]
        .filter(Boolean)
        .join("\n\n")}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="To" text={fields.to} icon={senderFace(fields.to)} />
          {fields.cc && <Detail.Metadata.Label title="Cc" text={fields.cc} />}
          {fields.bcc && <Detail.Metadata.Label title="Bcc" text={fields.bcc} />}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="From" text={fields.from} icon={senderFace(fields.from)} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action title="Keep Writing" icon={Icon.Pencil} shortcut={keyFor("raycast.reading-pane")} onAction={pop} />
        </ActionPanel>
      }
    />
  );
}
