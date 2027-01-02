import { Tool } from "@raycast/api";
import { readApi } from "../connections";
import { findUrl } from "../lib/format";

type Input = {
  /** The page's web address. */
  url: string;
  /** later: to read it later. memory: to keep it for good. Default later. */
  target?: "later" | "memory";
};

export const confirmation: Tool.Confirmation<Input> = async ({ url, target }) => ({
  message: target === "memory" ? "Keep this page in your memory?" : "Save this page to Later?",
  info: [{ name: "Page", value: url }],
});

export default async function tool({ url: given, target }: Input) {
  const url = findUrl(given);
  if (!url) throw new Error("This is not a web address");
  const saved = target === "memory" ? await readApi().keep({ url }) : await readApi().savePage(url);
  return { id: saved.id, title: saved.title };
}
