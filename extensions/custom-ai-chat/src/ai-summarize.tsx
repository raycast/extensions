import { PromptCommandView } from "./ui/PromptCommandView";

export default function Command() {
  return (
    <PromptCommandView
      commandId="summarize"
      commandTitle="AI Summarize"
      resultHeading="Summary"
      workingText="_Summarizing…_"
      successTitle="Summarized"
      replaceSuccessTitle="Replaced with summary"
    />
  );
}
