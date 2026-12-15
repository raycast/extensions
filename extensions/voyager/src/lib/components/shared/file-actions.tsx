import { Action, Clipboard, Icon, showToast, Toast } from "@raycast/api";
import { useEffect, useState } from "react";
import { readableFile, type FileSelection } from "$lib/voyager/operations";

export function useReadableFile(path?: string, selection?: FileSelection) {
  const [file, setFile] = useState<FileSelection>();
  useEffect(() => {
    if (!path) return;
    let active = true;
    void readableFile(path, selection).then((value) => {
      if (active) setFile(value);
    });
    return () => {
      active = false;
    };
  }, [path, selection]);

  return file && file.path === path && (!selection || file === selection) ? file : undefined;
}

export function FileClipboardActions({ file }: { file: FileSelection }) {
  const { path } = file;

  async function transfer(observed: FileSelection, paste: boolean) {
    if (!(await readableFile(path, observed))) {
      await showToast({ style: Toast.Style.Failure, title: "File Unavailable", message: "Select the file again." });
      return;
    }
    try {
      if (paste) {
        await Clipboard.paste({ file: path });
      } else {
        await Clipboard.copy({ file: path });
        await showToast({ style: Toast.Style.Success, title: "Copied File" });
      }
    } catch {
      await showToast({
        style: Toast.Style.Failure,
        title: paste ? "Couldn’t Paste File" : "Couldn’t Copy File",
        message: paste ? "Use Copy File, then paste in the other app." : "Check access to the file and try again.",
      });
    }
  }

  return (
    <>
      <Action title="Copy File" icon={Icon.Clipboard} onAction={() => transfer(file, false)} />
      <Action title="Paste File in Active App" icon={Icon.ArrowRightCircle} onAction={() => transfer(file, true)} />
    </>
  );
}
