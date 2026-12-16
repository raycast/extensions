import { Editor } from "./lib/editor";
import { type Config } from "./lib/model";

export default function Create({ launchContext }: { launchContext?: { config?: Config } }) {
  return <Editor config={launchContext?.config} />;
}
