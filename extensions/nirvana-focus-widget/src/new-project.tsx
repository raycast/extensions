import { Editor } from "./lib/editor";
import { defaults } from "./lib/model";

export default function NewProject() {
  return <Editor config={defaults("projects")} />;
}
