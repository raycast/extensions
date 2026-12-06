import { InputBar } from "./input-bar";
import { ask } from "./record-item";

export default function Command() {
  return (
    <InputBar
      placeholder="Ask the Standards AI…"
      icon="sparkles"
      color="iris"
      title="Ask AI"
      hint="Type your question, then press Enter"
      actionTitle="Send to the AI"
      onSubmit={(question) => ask(question, { closeFirst: true })}
    />
  );
}
