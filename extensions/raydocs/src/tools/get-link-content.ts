import { getLinkMarkdown } from "@/utils/content";
import { logger } from "@chrismessina/raycast-logger";

type Input = {
  /** The `url.markdown` value of a page, copied exactly from the Get Links result. Never guess it. */
  markdownUrl: string;
};

export default async function getDocumentationLinkContent(input: Input) {
  logger.log("[AI] Get Link Content", input.markdownUrl);
  const markdown = await getLinkMarkdown(input.markdownUrl);
  return markdown;
}
