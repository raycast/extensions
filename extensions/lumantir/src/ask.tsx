import { LaunchProps } from "@raycast/api";
import { AnswerView } from "./shared";
import { routeQuestion } from "./format";

export default function Command(props: LaunchProps<{ arguments: Arguments.Ask }>) {
  return <AnswerView query={routeQuestion(props.arguments.question)} />;
}
