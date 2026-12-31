import { Action, Clipboard, confirmAlert, getPreferenceValues, Icon, showHUD, Keyboard } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getAccounts } from "./accounts";
import { tempFolder } from "./links";
import { readLog } from "./logs";
import { upload } from "./mclogs";
import { redact, Show } from "./redact";
import { withToast } from "./toast";

export function shownNames(): Show {
  const { showName, showComputer } = getPreferenceValues<Preferences>();
  return { name: showName, computer: showComputer };
}

function hidden({ name, computer }: Show) {
  if (name && computer) return "";
  if (name) return " without your computer name";
  return computer ? " without your player name" : " without your name";
}

const confirmNameLeft = (verb: string, what: string) =>
  confirmAlert({
    title: `${verb} ${what} anyway?`,
    message: "Your accounts could not be loaded, so your player name may still be in it.",
    primaryAction: { title: `${verb} Anyway` },
  });

export async function copyRedacted(
  what: string,
  read: () => Promise<string>,
  show: Show,
  asFile?: string,
  readAll?: () => Promise<string>,
) {
  try {
    const [text, all, accounts] = await Promise.all([read(), readAll?.(), getAccounts().catch(() => undefined)]);
    if (!accounts && !show.name && !(await confirmNameLeft("Copy", what))) return;
    const hiddenText = redact(text, accounts ?? [], show, undefined, all);
    const safe = what === "line" ? hiddenText.trimEnd().split("\n").at(-1)! : hiddenText;
    if (asFile) {
      const file = join(await tempFolder(), asFile.replace(/[\\/:*?"<>|]/g, "-"));
      await writeFile(file, safe);
      await Clipboard.copy({ file });
    } else {
      await Clipboard.copy(safe);
    }
    await showHUD(`Copied ${what}${hidden(accounts ? show : { ...show, name: true })}`);
  } catch (error) {
    await showFailureToast(error, { title: `Could not copy ${what}` });
  }
}

export const uploadLog = (path: string, read = () => readLog(path)) =>
  withToast(
    "Uploading log",
    "Link copied",
    "Could not upload log",
    async () => {
      const [text, accounts] = await Promise.all([read(), getAccounts().catch(() => undefined)]);
      if (!accounts && !(await confirmNameLeft("Upload", "log"))) return false;
      const url = await upload(redact(text, accounts ?? []));
      await Clipboard.copy(url);
      return url;
    },
    path,
  );

export function CopyLogActions({ name, path }: { name: string; path: string }) {
  const read = () => readLog(path);
  return (
    <>
      <Action
        title="Copy Log"
        icon={Icon.Clipboard}
        shortcut={Keyboard.Shortcut.Common.Copy}
        onAction={() => copyRedacted("log", read, shownNames())}
      />
      <Action
        title="Copy Log as File"
        icon={Icon.Document}
        onAction={() => copyRedacted("log", read, shownNames(), `${name}.log`)}
      />
      <Action title="Upload Log to Mclo.gs" icon={Icon.Upload} onAction={() => uploadLog(path)} />
    </>
  );
}
