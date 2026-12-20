import { constants, promises as fs } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { LinkingError } from "../link";
import { assistantText, userRequest } from "./codex-annotations";
import { plainMarkdown, writeMarkdownFolder } from "./codex-assets";
import { type ChatMessage, renderChatHtml } from "./codex-html";

export { conversationFile } from "./codex-assets";

async function selectedRollout(id: string) {
  const codex = join(homedir(), ".codex");
  const sessions = join(codex, "sessions");
  for (const root of [codex, sessions]) {
    if (!(await fs.lstat(root)).isDirectory()) throw new LinkingError("Open a local Codex chat first.");
  }
  // Only enumerate date directories. Never open other chats to identify a title.
  let folders = [sessions];
  for (const part of [/^\d{4}$/, /^(0[1-9]|1[0-2])$/, /^(0[1-9]|[12]\d|3[01])$/]) {
    const next: string[] = [];
    for (const folder of folders) {
      for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
        if (entry.isDirectory() && part.test(entry.name)) next.push(join(folder, entry.name));
      }
    }
    folders = next;
  }
  const pattern = new RegExp(`^rollout-\\d{4}-\\d\\d-\\d\\dT\\d\\d-\\d\\d-\\d\\d-${id}\\.jsonl$`, "i");
  let path: string | undefined;
  for (const folder of folders) {
    for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
      if (!entry.isFile() || !pattern.test(entry.name)) continue;
      if (path) throw new LinkingError("More than one local file matches this Codex chat.");
      path = join(folder, entry.name);
    }
  }
  if (!path) throw new LinkingError("This chat is unavailable in local Codex sessions.");
  return path;
}

function sensitive(text: string) {
  return (
    /(?:authorization|cookie|api[ _-]?key|password|passwd|secret|token|private[ _-]?key)["']?\s*[:=]|\bbearer\s+\S+|-----BEGIN [\w ]*PRIVATE KEY-----/i.test(
      text,
    ) ||
    /\b(?:sk-|github_pat_|gh[pousr]_|xox[baprs]-)[\w-]{12,}|\bAKIA[A-Z\d]{16}\b|\beyJ[\w-]+\.[\w-]+\.[\w-]+|https?:\/\/[^/\s]+@/i.test(
      text,
    )
  );
}

type Message = ChatMessage & { event: boolean };

// An empty entry preserves the position of an unavailable attachment without passing on a remote URL.
function imageReference(value: unknown, local: boolean): string {
  if (typeof value !== "string") return "";
  if (/^data:image\/(?:png|jpe?g|gif|webp|avif);base64,/i.test(value)) return value;
  if (!/\.(?:png|jpe?g|gif|webp|avif)$/i.test(value) || /\p{Cc}/u.test(value)) return "";
  if (/^(?:file:\/\/)?\/(?!\/)/i.test(value)) return value;
  return local && !value.includes(":") && !value.startsWith("//") && !value.split("/").includes("..") ? value : "";
}

function uniqueImages(images: string[]) {
  const seen = new Set<string>();
  return images.filter((image) => {
    if (!image) return true;
    if (seen.has(image)) return false;
    seen.add(image);
    return true;
  });
}

// The UI event and model input may contain different representations of the same selection.
function mergeInput(event: Message, input: Message): Message {
  if (!event.annotations && input.annotations) event = { ...event, annotations: input.annotations };
  const images = input.images;
  if (!images?.length) return event;
  if (event.images) {
    if (images.length !== event.images.length || !images.every((source) => source.startsWith("data:"))) return event;
    if (event.images.some((source) => source.startsWith("data:") && !images.includes(source))) return event;
  }
  return { ...event, images };
}

function message(type: string, payload: Record<string, unknown>): Message | undefined {
  if (payload.hidden || payload.moderation || (payload.recipient && payload.recipient !== "all")) return;
  if (payload.phase && !["final_answer", "partial_answer", "commentary"].includes(String(payload.phase))) return;
  if (payload.channel && payload.channel !== "final" && payload.channel !== "commentary") return;
  const event = type === "event_msg";
  let speaker: Message["speaker"];
  let text: string;
  let annotations: Message["annotations"];
  let images: string[] = [];
  if (event) {
    if (payload.type !== "user_message" && payload.type !== "agent_message") return;
    speaker = payload.type === "user_message" ? "User" : "Assistant";
    if (speaker === "User") {
      if (Array.isArray(payload.images)) images = payload.images.map((image) => imageReference(image, false));
      if (Array.isArray(payload.local_images)) {
        for (const path of payload.local_images) images.push(imageReference(path, true));
      }
    }
    if (typeof payload.message !== "string" && !images.length) return;
    text = typeof payload.message === "string" ? payload.message : "";
  } else {
    if (type !== "response_item" || payload.type !== "message" || !Array.isArray(payload.content)) return;
    if (payload.role !== "user" && payload.role !== "assistant") return;
    speaker = payload.role === "user" ? "User" : "Assistant";
    const kind = speaker === "User" ? "input_text" : "output_text";
    const parts = payload.content.filter((part) => part && !part.hidden && !part.moderation);
    if (speaker === "User") {
      images = parts.filter((part) => part.type === "input_image").map((part) => imageReference(part.image_url, false));
    }
    text = parts
      .filter((part) => part.type === kind && typeof part.text === "string")
      .filter((part) => !images.length || !/^<\/?image(?: name=[^\n]*)?>$/i.test(part.text.trim()))
      .map((part) => part.text)
      .join("\n");
  }
  if (speaker === "Assistant") text = assistantText(text.replace(/\s*<oai-mem-citation>[\s\S]*$/i, ""));
  else ({ text, annotations } = userRequest(text));
  if (!text.trim() && !images.length && !annotations && !(event && speaker === "User")) return;
  const content = annotations ? [text, ...annotations.flatMap(({ quote, comment }) => [quote, comment])] : [text];
  if (
    content.some((part) =>
      /<(?:environment_context|instructions|user_instructions|turn_aborted|subagent_notification|system|developer|tool_output|oai-mem-citation|permissions instructions|collaboration_mode|skills_instructions|multi_agent_role)\b|^# (?:AGENTS\.md instructions|Context from my IDE)/im.test(
        part,
      ),
    )
  )
    return;
  if (content.some(sensitive)) {
    return { speaker, event, text: "_This message was omitted because it may contain private information._" };
  }
  const result: Message = { speaker, text, event };
  if (images.length) result.images = uniqueImages(images);
  if (annotations) result.annotations = annotations;
  return result;
}

async function transcript(id: string) {
  const file = await fs.open(await selectedRollout(id), constants.O_RDONLY | constants.O_NOFOLLOW);
  const messages: (Message | { rollback: number })[] = [];
  const eventSpeakers = new Set<Message["speaker"]>();
  let verified = false;
  let cwd: string | undefined;
  let adjacent: { message: Message; turn: unknown } | { original: Message } | "hidden" | undefined;
  try {
    for await (const line of file.readLines()) {
      if (!line.trim()) continue;
      const previous = adjacent;
      adjacent = undefined;
      const { type, payload } = JSON.parse(line);
      if (!verified || type === "session_meta") {
        if (type !== "session_meta" || payload?.id?.toLowerCase() !== id) {
          throw new LinkingError("The local Codex session does not match the selected chat.");
        }
        if (!verified && typeof payload.cwd === "string") cwd = payload.cwd;
        verified = true;
        continue;
      }
      if (!payload || (type !== "event_msg" && type !== "response_item")) continue;
      if (type === "event_msg") {
        if (payload.type === "user_message") eventSpeakers.add("User");
        if (payload.type === "agent_message") eventSpeakers.add("Assistant");
        if (payload.type === "thread_rolled_back") {
          if (!Number.isSafeInteger(payload.num_turns) || payload.num_turns < 0) {
            throw new LinkingError("Could not verify the current version of this Codex chat.");
          }
          messages.push({ rollback: payload.num_turns });
          continue;
        }
      }
      const item = message(type, payload);
      // An input directly beside a hidden event could belong to it, even when both user prompts match.
      if (!item && type === "event_msg" && payload.type === "user_message") {
        adjacent = "hidden";
        if (previous && previous !== "hidden" && "original" in previous)
          messages[messages.length - 1] = previous.original;
        // A filtered prompt still starts a turn that the user can roll back.
        messages.push({ speaker: "User", event: true, text: "" });
      }
      if (!item) continue;
      if (item.speaker === "User") {
        if (!item.event && previous === "hidden") continue;
        // Pair adjacent records only. Repeated prompts can have different attachments on every turn.
        if (
          previous &&
          previous !== "hidden" &&
          "message" in previous &&
          item.event !== previous.message.event &&
          (!previous.turn || !payload.turn_id || previous.turn === payload.turn_id) &&
          item.text.trim() === previous.message.text.trim()
        ) {
          if (!item.event) adjacent = { original: previous.message };
          messages[messages.length - 1] = item.event
            ? mergeInput(item, previous.message)
            : mergeInput(previous.message, item);
          continue;
        }
        adjacent = { message: item, turn: payload.turn_id };
      }
      messages.push(item);
    }
  } finally {
    await file.close();
  }
  const visible: ChatMessage[] = [];
  for (const item of messages) {
    if ("rollback" in item) {
      let turns = item.rollback;
      while (turns && visible.length) {
        if (visible.pop()?.speaker === "User") turns--;
      }
    } else {
      // Modern sessions also store the model inputs. Prefer the visible UI events for each speaker.
      const { event, ...message } = item;
      if (event || !eventSpeakers.has(message.speaker)) visible.push(message);
    }
  }
  return {
    messages: visible.filter((item) => item.text.trim() || item.images?.length || item.annotations?.length),
    cwd,
  };
}

export async function captureCodexFile(id: string, title: string) {
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) throw new LinkingError("Choose a local Codex chat.");
  const name = sensitive(title) ? "Codex Chat" : title.replace(/\s+/g, " ").trim() || "Codex Chat";
  return {
    title: name,
    async write(path: string, format: "md" | "html" | "mdAssets" = "md") {
      const { messages, cwd } = await transcript(id.toLowerCase()).catch((error) => {
        if (error instanceof LinkingError) throw error;
        throw new LinkingError("Could not read the selected Codex chat. Try again after the turn finishes.");
      });
      const visible =
        format === "md" ? messages.filter(({ text, annotations }) => text.trim() || annotations?.length) : messages;
      if (!visible.length) {
        if (messages.length)
          throw new LinkingError(
            "This chat only contains images. Choose HTML or Markdown with Assets to include them.",
          );
        throw new LinkingError("This Codex chat has no visible text or images to export.");
      }
      if (format === "mdAssets") {
        return writeMarkdownFolder(path, id.toLowerCase(), name, visible, cwd);
      }
      const body =
        format === "html"
          ? await renderChatHtml(id, name, visible, cwd)
          : `# ${name}\n\n${(await Promise.all(visible.map(plainMarkdown))).join("\n\n")}\n`;
      await fs.writeFile(path, body, { flag: "wx", mode: 0o600 });
    },
  };
}
