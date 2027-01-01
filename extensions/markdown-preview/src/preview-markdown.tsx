import { LaunchProps } from "@raycast/api";
import { Editor } from "./components/Editor";
import { Preview } from "./components/Preview";

export default function PreviewMarkdown(props: LaunchProps<{ arguments: Arguments.PreviewMarkdown }>) {
  const text = props.arguments.text?.trim();
  return text ? <Preview markdown={text} /> : <Editor />;
}
