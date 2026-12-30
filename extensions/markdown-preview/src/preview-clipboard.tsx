import { LoadedText } from "./components/LoadedText";
import { Preview } from "./components/Preview";
import { clipboardText } from "./lib/sources";

export default function PreviewClipboard() {
  return (
    <LoadedText load={clipboardText} loadingTitle="Reading the clipboard">
      {(markdown) => <Preview markdown={markdown} />}
    </LoadedText>
  );
}
