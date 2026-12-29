import { PromptCommandView } from "./ui/PromptCommandView";

export default function Command() {
  return (
    <PromptCommandView
      commandId="fix-writing"
      commandTitle="AI Fix Writing"
      resultHeading="Corrected Text"
      workingText="_Checking writing…_"
      successTitle="Writing checked"
      replaceSuccessTitle="Replaced with corrected text"
    />
  );
}
