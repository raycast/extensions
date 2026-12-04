import { LaunchProps } from "@raycast/api";
import { AnswerView, AskForm } from "./components/BloopAI";

/** A question about your mail for Bloop's own AI, with the AI and key chosen in Bloop. */
export default function AskBloopAI(props: LaunchProps<{ arguments: Arguments.AskBloopAi }>) {
  const question = props.arguments.question?.trim();
  return question ? <AnswerView question={question} isRoot /> : <AskForm isRoot />;
}
