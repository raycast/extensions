import { environment } from "@raycast/api";
import { read } from "./bearing";

export type Message = {
  id: string;
  role: "user" | "assistant";
  /** Markdown. A chart is an image that points at `visual:0`, `visual:1` and so on in `svgs`. */
  text: string;
  svgs: string[];
  /** What the coach offers to change, one line each. */
  actions: string[];
  applied: boolean;
  /** What couldn't be done when the changes were applied. */
  failed?: string;
};

/** Sends a message, asks for today's brief, or (with neither) reads the recent chat. */
export const coach = async (args: { message?: string; brief?: boolean } = {}) => {
  try {
    return (await read<{ messages: Message[] }>("ask_coach", { ...args, visuals: environment.appearance })).messages;
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("Unknown tool"))
      throw new Error("Update Bearing on this Mac to talk to your coach here.");
    throw e;
  }
};

/** The reply with its charts drawn in. Any other image is turned into a link, so a reply never loads something from the web. */
export const markdown = (m: Message) =>
  m.text
    .replace(/!\[(?![^\]]*\]\(visual:\d+\))/g, "[")
    .replace(/!\[([^\]]*)\]\(visual:(\d+)\)/g, (_, title, n) =>
      m.svgs[n] ? `![${title}](data:image/svg+xml;base64,${Buffer.from(m.svgs[n]).toString("base64")})` : "",
    );
