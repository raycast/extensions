import { PromptCommandView } from "./ui/PromptCommandView";

export default function Command() {
  return (
    <PromptCommandView
      commandId="rewrite"
      commandTitle="AI Rewrite"
      resultHeading="Rewritten Text"
      workingText="_Rewriting…_"
      successTitle="Rewritten"
      replaceSuccessTitle="Replaced with rewrite"
    />
  );
}
