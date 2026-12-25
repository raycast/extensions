import { AnswerView } from "./shared";

export default function Command() {
  return <AnswerView query={{ kind: "now" }} />;
}
