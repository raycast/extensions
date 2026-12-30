import { PromptCommandView } from "./PromptCommandView";

export function TranslateView({ language }: { language?: string }) {
  return (
    <PromptCommandView
      commandId="translate"
      commandTitle="AI Translate"
      resultHeading="Translation"
      workingText="_Translating…_"
      successTitle="Translated"
      replaceSuccessTitle="Replaced with translation"
      language={language}
    />
  );
}
