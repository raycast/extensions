import { Effect } from "effect";
import { createCard, runTeak } from "../lib/api";
import { decodeToolInput, RequiredText } from "../lib/apiSchemas";
import { extractFirstHttpUrl } from "../lib/capture";

const Content = RequiredText("Provide text or a URL to save.");

const save = Effect.fn("tools.saveCard")(function* (raw: unknown) {
  yield* decodeToolInput(Content)(raw);
  const content = String(raw);
  const url = extractFirstHttpUrl(content);
  const result = yield* createCard({
    content,
    source: "raycast_ai_tool",
    url: url ?? undefined,
  });
  return result.resaved
    ? `Already in Teak, moved to the top: ${result.cardId}`
    : `Saved to Teak: ${result.cardId}`;
});

export default function tool(content: string) {
  return runTeak(save(content), "silent");
}
