import fs from "node:fs";
import {
  Action,
  ActionPanel,
  BrowserExtension,
  Clipboard,
  environment,
  Form,
  getSelectedText,
  Icon,
  type Keyboard,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import { dedupeEntries, readLink } from "./lib/batch-entries.js";
import { QUALITIES, QUALITY_TITLES, type Quality } from "./lib/batch-quality.js";
import { BATCH_LIMIT, startBatch } from "./lib/batch-start.js";
import { alreadyRunningMessage } from "./lib/choose-videos.js";
import { plural } from "./lib/history-labels.js";
import { extractLinks } from "./lib/links.js";
import {
  addedLinksTitle,
  addTabLinks,
  formReadingTitle,
  nothingToStart,
  readLinks,
  skippedCount,
  skippedSummary,
  startedWithSkipped,
  textAfterBatch,
  toPicks,
  type SkippedLink,
} from "./lib/read-links.js";
import { UPDATE_LIBRARIES_SHORTCUT } from "./lib/shortcuts.js";
import {
  autoLoadUrlFromClipboard,
  autoLoadUrlFromSelectedText,
  copyToClipboardAction,
  downloadPath,
  enableBrowserExtensionSupport,
  failToast,
  getffmpegPath,
  getffprobePath,
  getytdlPath,
} from "./utils.js";
import { ChooseVideos } from "./views/choose-videos.js";
import Installer from "./views/installer.js";
import Updater from "./views/updater.js";
import { batchHistory, WithToast } from "./views/with-toast.js";

const IMPORT_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "b" },
  Windows: { modifiers: ["ctrl", "shift"], key: "b" },
};
const CANCEL_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "." },
  Windows: { modifiers: ["ctrl"], key: "." },
};

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const copyErrorAction = (text: string) => copyToClipboardAction("Copy Error", text);

// The links to start with, from the same places and preferences as Download Video.
// Nobody chose this text for its links, so bare domains in it don't count.
async function findLinks(): Promise<string[]> {
  if (autoLoadUrlFromClipboard) {
    const links = extractLinks((await Clipboard.readText()) ?? "", { bareDomains: false });
    if (links.length > 0) return links;
  }
  if (autoLoadUrlFromSelectedText) {
    // It throws when no text is selected.
    const links = extractLinks(await getSelectedText().catch(() => ""), { bareDomains: false });
    if (links.length > 0) return links;
  }
  if (enableBrowserExtensionSupport && environment.canAccess(BrowserExtension)) {
    const tabs = await BrowserExtension.getTabs().catch(() => []);
    return extractLinks(addTabLinks("", [tabs.find((tab) => tab.active)?.url]).text);
  }
  return [];
}

export default function DownloadMultiple() {
  const { push, pop } = useNavigation();
  const [installs, setInstalls] = useState(0);
  const [isBusy, setIsBusy] = useState(false);
  const isBusyRef = useRef(false);
  const controllerRef = useRef<AbortController>(undefined);

  const { handleSubmit, itemProps, values, setValue, setValidationError } = useForm<{ text: string; quality: string }>({
    initialValues: { text: "", quality: "best" },
    validation: {
      text: (text) => (extractLinks(text ?? "").length === 0 ? "No links found" : undefined),
    },
    onSubmit: async ({ text, quality }) => {
      if (isBusyRef.current) return;
      isBusyRef.current = true;
      setIsBusy(true);
      try {
        await download(text, quality as Quality);
      } finally {
        isBusyRef.current = false;
        setIsBusy(false);
      }
    },
  });
  const textRef = useRef(values.text);
  textRef.current = values.text;
  const setText = (text: string) => {
    setValue("text", text);
    setValidationError("text", undefined);
  };

  useEffect(() => () => controllerRef.current?.abort(), []);

  usePromise(findLinks, [], {
    // Fills the box only while it is still empty, so text you typed is kept.
    onData: (links) => {
      if (links.length > 0 && !textRef.current) setText(links.join("\n"));
    },
    // Autofill is a convenience: with no links found, the box just starts empty.
    onError: () => undefined,
  });

  const missingExecutable = useMemo(
    () =>
      [
        { name: "yt-dlp", path: getytdlPath() },
        { name: "ffmpeg", path: getffmpegPath() },
        { name: "ffprobe", path: getffprobePath() },
      ].find(({ path }) => !fs.existsSync(path))?.name,
    [installs],
  );

  const showNothingToStart = (toast: Toast, skipped: SkippedLink[]) => {
    const { title, message, problems, needsUpdate } = nothingToStart(skipped);
    if (!needsUpdate) {
      failToast(toast, { title, message, primaryAction: copyErrorAction(problems) });
      return;
    }
    failToast(toast, {
      title,
      message,
      primaryAction: {
        title: "Update Libraries",
        shortcut: UPDATE_LIBRARIES_SHORTCUT,
        onAction: () => push(<Updater />),
      },
      secondaryAction: copyErrorAction(problems),
    });
  };

  const openBatch = (batchId: string, options: Omit<Toast.Options, "style">) =>
    push(batchHistory(batchId, options, pop));

  const download = async (submitted: string, quality: Quality) => {
    const links = extractLinks(submitted);
    const controller = new AbortController();
    const { signal } = controller;
    controllerRef.current = controller;
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: formReadingTitle(0, links.length),
      primaryAction: { title: "Cancel", shortcut: CANCEL_SHORTCUT, onAction: () => controller.abort() },
    });

    let read: Awaited<ReturnType<typeof readLinks>>;
    try {
      read = await readLinks(links, {
        read: (link, signal) => readLink(link, getytdlPath(), signal),
        signal,
        onProgress: (done) => {
          toast.title = formReadingTitle(done, links.length);
        },
      });
    } catch (error) {
      await toast.hide().catch(() => undefined);
      if (signal.aborted) return;
      throw error;
    }

    const { skipped } = read;
    if (read.results.length === 0) {
      showNothingToStart(toast, skipped);
      return;
    }
    const results = dedupeEntries(read.results);

    if (results.some(({ playlist }) => playlist)) {
      await toast.hide().catch(() => undefined);
      const chooser = <ChooseVideos results={results} quality={quality} onStarted={openBatch} />;
      if (skipped.length === 0) {
        push(chooser);
        return;
      }
      const { title, message, problems } = skippedSummary(skipped);
      push(
        <WithToast show={() => showFailureToast(message, { title, primaryAction: copyErrorAction(problems) })}>
          {chooser}
        </WithToast>,
      );
      return;
    }

    const picks = toPicks(results);
    const problems = skipped.length > 0 ? skippedSummary(skipped).problems : "";
    const withProblems = (text: string) => [text, problems].filter(Boolean).join("\n");
    const count = plural(Math.min(picks.length, BATCH_LIMIT), "Download");
    toast.title = `Starting ${count}`;
    toast.primaryAction = undefined;
    try {
      const { batchId, started, conflicts, total } = await startBatch(picks, quality, {
        downloadFolder: downloadPath,
        ytdlPath: getytdlPath(),
        ffmpegPath: getffmpegPath(),
      });
      const current = textRef.current;
      const text = textAfterBatch({ current, submitted, results: read.results, picks });
      if (text !== current) setText(text);
      if (started.length === 0) {
        const message = alreadyRunningMessage(total);
        failToast(toast, {
          title: ["Already Running", skipped.length > 0 && skippedCount(skipped.length)].filter(Boolean).join(", "),
          message,
          primaryAction: copyErrorAction(withProblems(message)),
        });
        return;
      }
      await toast.hide().catch(() => undefined);
      openBatch(batchId, {
        ...startedWithSkipped({ started: started.length, conflicts: conflicts.length, total }, skipped.length),
        primaryAction: problems ? copyErrorAction(problems) : undefined,
      });
    } catch (error) {
      failToast(toast, {
        title: `Could Not Start ${count}`,
        message: errorText(error),
        primaryAction: copyErrorAction(withProblems(errorText(error))),
      });
    }
  };

  const importTabs = async () => {
    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Reading Browser Tabs" });
      const tabs = await BrowserExtension.getTabs();
      const { text, added } = addTabLinks(
        textRef.current,
        tabs.map(({ url }) => url),
      );
      if (added > 0) setText(text);
      toast.style = Toast.Style.Success;
      toast.title = addedLinksTitle(added);
    } catch (error) {
      await showFailureToast(error, {
        title: "Could Not Read Browser Tabs",
        primaryAction: copyErrorAction(errorText(error)),
      });
    }
  };

  if (missingExecutable) {
    return <Installer executable={missingExecutable} onRefresh={() => setInstalls((count) => count + 1)} />;
  }

  return (
    <Form
      isLoading={isBusy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Download Batch" icon={Icon.Download} onSubmit={handleSubmit} />
          {/* Not during a read, as its toast would replace the one with Cancel. */}
          {!isBusy && environment.canAccess(BrowserExtension) && (
            <Action
              title="Import URLs from Browser Tabs"
              icon={Icon.Globe}
              shortcut={IMPORT_SHORTCUT}
              onAction={importTabs}
            />
          )}
        </ActionPanel>
      }
    >
      <Form.TextArea
        {...itemProps.text}
        title="URLs"
        placeholder="One link per line, or any text with links in it"
        autoFocus
      />
      <Form.Dropdown {...itemProps.quality} title="Quality">
        {QUALITIES.map((value) => (
          <Form.Dropdown.Item key={value} title={QUALITY_TITLES[value]} value={value} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
