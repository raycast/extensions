import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { editReply } from "swift:../../ReplyComposer";
import type { ReplyKind } from "../bridge/compose";
import type { ReplySource } from "../bridge/mail";
import type { ComposeSession } from "../bridge/types";
import { originalText } from "./body";

interface EditingResult {
  body: string;
  send: boolean;
}

function isResult(value: unknown): value is EditingResult {
  return (
    typeof value === "object" &&
    value !== null &&
    "body" in value &&
    typeof value.body === "string" &&
    "send" in value &&
    typeof value.send === "boolean"
  );
}

export async function writeSideBySide(
  fields: ComposeSession["frontmatter"],
  kind: ReplyKind,
  body: string,
  source?: ReplySource,
): Promise<EditingResult> {
  const payload = JSON.stringify({
    to: fields.to,
    from: fields.from,
    subject: fields.subject,
    cc: fields.cc ?? "",
    bcc: fields.bcc ?? "",
    replyAll: kind === "reply_all",
    original: originalText(source?.body) || source?.row.snippet || "",
    body,
  });
  const directory = await mkdtemp(join(tmpdir(), "mxr-reply-"));
  const channel = join(directory, "editor");
  const server = createServer();
  let cleanup: Promise<void> | undefined;
  const removeChannel = () => (cleanup ??= rm(directory, { recursive: true, force: true }));
  try {
    const result = await new Promise<unknown>((resolve, reject) => {
      server.once("error", reject);
      server.once("connection", (peer) => {
        server.close(() => void removeChannel().catch(reject));
        peer.once("error", reject);
        peer.end(payload);
      });
      server.listen(channel, () => {
        Promise.resolve()
          .then(() => editReply(channel))
          .then(resolve, reject);
      });
    });
    if (!isResult(result)) throw new Error("No reply returned from the editor.");
    return result;
  } finally {
    if (server.listening) server.close();
    await removeChannel();
  }
}
