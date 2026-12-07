import { Detail } from "@raycast/api";
import { AI_UNAVAILABLE_MARKDOWN, AIResult } from "./components/AIResult";
import { LoadedText } from "./components/LoadedText";
import { canUseAI } from "./lib/raycast";
import { selectedOrClipboardText } from "./lib/sources";

export default function ConvertToMarkdown() {
  if (!canUseAI()) return <Detail navigationTitle="Convert to Markdown" markdown={AI_UNAVAILABLE_MARKDOWN} />;
  return (
    <LoadedText load={selectedOrClipboardText} loadingTitle="Reading the selection">
      {(text) => <AIResult task="convert" markdown={text} />}
    </LoadedText>
  );
}
