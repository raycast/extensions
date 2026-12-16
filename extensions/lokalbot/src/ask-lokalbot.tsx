import type { LaunchProps } from "@raycast/api";
import { AnswerView } from "./answer-view";
import { useLokalBotAnswer } from "./use-lokalbot-answer";

export default function Command(
  props: LaunchProps<{ arguments: Arguments.AskLokalbot }>,
) {
  const question = props.arguments.question.trim();
  const { state, retry } = useLokalBotAnswer(
    question ? { args: ["ask", question] } : null,
  );

  return (
    <AnswerView
      state={state}
      loadingMarkdown={`## ${question}\n\nAsking LokalBot… The first question after LokalBot starts can take up to a minute while its local model loads.`}
      labels={[{ title: "Question", text: question }]}
      resultActions={[
        { kind: "copy", title: "Copy Answer" },
        { kind: "paste", title: "Paste Answer" },
      ]}
      retry={retry}
    />
  );
}
