import { PromptCommandView } from "./ui/PromptCommandView";

export default function Command() {
  return (
    <PromptCommandView
      commandId="explain"
      commandTitle="AI Explain"
      resultHeading="Explanation"
      workingText="_Explaining…_"
      successTitle="Explained"
      replaceSuccessTitle="Replaced with explanation"
    />
  );
}
