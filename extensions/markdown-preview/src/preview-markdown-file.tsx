import { LoadedText } from "./components/LoadedText";
import { Preview } from "./components/Preview";
import { finderMarkdownFile } from "./lib/sources";

export default function PreviewMarkdownFile() {
  return (
    <LoadedText load={finderMarkdownFile} loadingTitle="Reading the Finder selection">
      {(file) => <Preview markdown={file.markdown} baseFolder={file.folder} />}
    </LoadedText>
  );
}
