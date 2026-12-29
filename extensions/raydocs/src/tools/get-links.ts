import { getLinks } from "@/utils/links";
import { logger } from "@chrismessina/raycast-logger";

export default async function getDocumentationLinks() {
  logger.log("[AI] Get Links");
  const resLinks = await getLinks();
  return resLinks;
}
