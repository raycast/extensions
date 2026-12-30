import {
  copyFirefoxBrowserPath,
  copySafariWebAppPath,
  getChromiumBrowserPath,
  getFocusFinderPath,
  getFocusWindowPath,
  getFocusWindowTitle,
  getQSpacePathUrls,
  getArcFocusedPageUrl,
  getCrestFocusedPageUrl,
  getNotionPageUrl,
  getRadianPageUrl,
  rewriteRadianCopy,
  getVSCodeActiveFilePath,
  getWebkitBrowserPath,
} from "./applescript-utils";
import {
  Application,
  captureException,
  Clipboard,
  getSelectedFinderItems,
  PopToRootType,
  showHUD,
  showToast,
  Toast,
  updateCommandMetadata,
  getPreferenceValues,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import {
  copyUrlContent,
  copyWhenUnSupported,
  multiPathSeparator,
  showCopyTip,
  showHudEmoji,
  showLastCopy,
  showTabTitle,
} from "../types/preferences";
import parseUrl from "parse-url";
import { formatHomePath, formatPathHUD, formatPathSubtitle, formatURLHUD } from "./path-format";
import { getSelectedPickerPaths } from "./picker-selection";
import * as os from "node:os";
import {
  arcBundleId,
  crestBundleId,
  firefoxBrowsers,
  notionBundleId,
  radianBundleId,
  vsCodeBundleIds,
} from "./constants";

export const isEmpty = (string: string | null | undefined) => {
  return !(string != null && String(string).length > 0);
};

const once = <T>(read: () => Promise<T>) => {
  let result: Promise<T> | undefined;
  return () => (result ??= read());
};

// Everything the command can find out about an app without pressing a key, clicking a
// menu item or touching the clipboard. Each read runs its script at most once.
const readsByApp = new WeakMap<Application, ReturnType<typeof createReads>>();
const createReads = (app: Application) => ({
  pickerPaths: once(() => getSelectedPickerPaths(app)),
  windowPath: once(() => getFocusWindowPath(app)),
  arcUrl: once(() => getArcFocusedPageUrl()),
  crestUrl: once(() => getCrestFocusedPageUrl()),
  chromiumUrl: once(() => getChromiumBrowserPath(app)),
  webkitUrl: once(() => getWebkitBrowserPath(app.name)),
  windowTitle: once(() => getFocusWindowTitle(app)),
});
const readsFor = (app: Application) => {
  let reads = readsByApp.get(app);
  if (!reads) {
    reads = createReads(app);
    readsByApp.set(app, reads);
  }
  return reads;
};

// Running the reads one after another took about half a second before the URL of a
// browser tab was read: long enough to switch tab and copy the URL of the wrong one.
// So they start together, as soon as the frontmost app is known. The results are still
// used in the same order as before: a picker selection, then a document path, then a
// URL, then the content for unsupported apps. A read that is not started here still
// runs when the command asks for it.
export const startReads = (app: Application) => {
  const reads = readsFor(app);
  // Commands that change the clipboard must wait for the picker and document checks.
  if (
    !vsCodeBundleIds.includes(app.bundleId ?? "") &&
    app.bundleId !== notionBundleId &&
    app.bundleId !== radianBundleId
  ) {
    if (app.bundleId === crestBundleId) {
      // Crest exposes its active Chromium or WebKit tab via the accessibility tree and has no
      // AppleScript scripting dictionary by default; fall back to Chromium/WebKit scripts only if empty.
      reads.crestUrl().then((url) => {
        if (isEmpty(url)) {
          reads.chromiumUrl().then((chromiumUrl) => {
            if (isEmpty(chromiumUrl)) {
              reads.webkitUrl();
              if (copyWhenUnSupported === "windowTitle") {
                reads.windowTitle();
              }
            }
          });
        }
      });
    } else {
      if (app.bundleId === arcBundleId) {
        reads.arcUrl();
      }
      // The scripts compete for the app's attention, so the ones that are only needed
      // when the app is not a Chromium browser wait until that is known.
      reads.chromiumUrl().then((url) => {
        if (isEmpty(url)) {
          reads.webkitUrl();
          if (copyWhenUnSupported === "windowTitle") {
            reads.windowTitle();
          }
        }
      });
    }
    if (showTabTitle) {
      reads.windowTitle();
    }
  }
  reads.pickerPaths();
  reads.windowPath();
};

const qSpaceUrlToPath = (url: string) => {
  if (!url.startsWith("file://")) {
    return url;
  }

  try {
    return decodeURIComponent(new URL(url).pathname);
  } catch {
    try {
      return decodeURIComponent(url.replace(/^file:\/\/(?:localhost)?/, ""));
    } catch {
      return url;
    }
  }
};

const updatePathMetadata = async (paths: string[], useTilde = true) => {
  const first = formatHomePath(paths[0], useTilde, os.homedir());
  await customUpdateCommandMetadata(formatPathSubtitle(first, paths.length));
};

export const copyQSpacePath = async () => {
  const { useTildeForHome } = await getPreferenceValues();
  const urls = await getQSpacePathUrls();
  const paths = urls
    .split(/\r?\n/)
    .map((url) => url.trim())
    .filter(Boolean)
    .map(qSpaceUrlToPath);

  if (paths.length === 0) {
    await showFailureHUD({ title: "Nothing to Copy", style: Toast.Style.Failure });
    return "";
  }

  const formatted = paths.map((path) => formatHomePath(path, useTildeForHome, os.homedir()));
  const path = formatted.join(multiPathSeparator);
  await Clipboard.copy(path);
  await showSuccessHUD(formatPathHUD(formatted, "📂", showHudEmoji !== false));
  await updatePathMetadata(paths);
  return path;
};

export const copyFinderPath = async () => {
  const { useTildeForHome } = getPreferenceValues();
  try {
    const items = await getSelectedFinderItems();
    const paths = items.length ? items.map((item) => item.path) : [await getFocusFinderPath()];
    const formatted = paths.map((path) => formatHomePath(path, useTildeForHome, os.homedir()));
    const content = formatted.join(multiPathSeparator);
    await Clipboard.copy(content);
    await showSuccessHUD(formatPathHUD(formatted, items.length ? "📄" : "📂", showHudEmoji !== false));
    await updatePathMetadata(paths);
  } catch (e) {
    console.error(String(e));
  }
};

export const copySelectedPickerPath = async (app: Application) => {
  const paths = await readsFor(app).pickerPaths();
  if (paths.length === 0) return false;
  const { useTildeForHome } = getPreferenceValues();
  const formatted = paths.map((path) => formatHomePath(path, useTildeForHome, os.homedir()));
  const content = formatted.join(multiPathSeparator);
  await Clipboard.copy(content);
  await showSuccessHUD(formatPathHUD(formatted, "📄", showHudEmoji !== false));
  await updatePathMetadata(paths, useTildeForHome);
  return true;
};

export const copyWindowPath = async (app: Application) => {
  const { useTildeForHome } = await getPreferenceValues();
  let path = vsCodeBundleIds.includes(app.bundleId ?? "") ? await getVSCodeActiveFilePath(app) : "";
  if (isEmpty(path)) {
    path = await readsFor(app).windowPath();
  }
  if (useTildeForHome) {
    path = path.replace(os.homedir(), "~");
  }
  if (!isEmpty(path)) {
    await Clipboard.copy(path);
    await showSuccessHUD(formatPathHUD([path], "📂", showHudEmoji !== false));
    await customUpdateCommandMetadata(path);
  }
  return path;
};

const tryCopyBrowserUrl = async (app: Application) => {
  // Arc: Little Arc windows and Peek previews are not reachable through Arc's
  // scripting dictionary, so read the focused web area first; otherwise the
  // underlying tab of the main window would be copied.
  let url = "";
  if (app.bundleId === arcBundleId) {
    url = await readsFor(app).arcUrl();
  } else if (app.bundleId === crestBundleId) {
    url = await readsFor(app).crestUrl();
  }
  if (app.bundleId === radianBundleId) {
    return getRadianPageUrl(app.bundleId);
  }
  // Notion: the desktop app is not a browser, so ask it to copy the page link.
  if (app.bundleId === notionBundleId) {
    url = await getNotionPageUrl(app);
  }
  // get extra browser web page url
  if (isEmpty(url)) {
    url = await readsFor(app).chromiumUrl();
  }
  if (isEmpty(url)) {
    url = await readsFor(app).webkitUrl();
  }
  return url;
};

export const copyUnSupportedAppContent = async (app: Application) => {
  let hudIcon: string;
  let copyContent: string;
  let shouldCopy = true;
  switch (copyWhenUnSupported) {
    case "windowTitle": {
      hudIcon = "🖥️ ";
      copyContent = await readsFor(app).windowTitle();
      break;
    }
    case "appName": {
      hudIcon = "💻 ";
      copyContent = app.name;
      break;
    }
    case "appPath": {
      hudIcon = "📂 ";
      copyContent = app.path;
      break;
    }
    case "bundleId": {
      hudIcon = "🪪 ";
      copyContent = app.bundleId ?? "";
      break;
    }
    default: {
      hudIcon = "";
      copyContent = "";
      shouldCopy = false;
      break;
    }
  }
  if (shouldCopy) {
    await Clipboard.copy(copyContent);
    await showSuccessHUD((showHudEmoji !== false ? hudIcon : "") + copyContent);
    await customUpdateCommandMetadata(copyContent);
  } else {
    await showFailureHUD({ title: "Nothing to Copy", style: Toast.Style.Failure });
  }
  return copyContent;
};

export const copyBrowserTabUrl = async (frontmostApp: Application) => {
  // get browser web page url
  const result = await tryCopyBrowserUrl(frontmostApp);
  let url = typeof result === "string" ? result : result.url;
  // Radian already handled the action. An abort must never copy a fallback title.
  if (frontmostApp.bundleId === radianBundleId && isEmpty(url)) {
    await showFailureHUD({ title: "Could not copy the Radian URL", style: Toast.Style.Failure });
    return null;
  }
  const needsCopy = !isEmpty(url);
  if (isEmpty(url)) {
    if (firefoxBrowsers.includes(frontmostApp.name.toLowerCase())) {
      url = await copyFirefoxBrowserPath(frontmostApp.name);
    } else if (frontmostApp.bundleId?.startsWith("com.apple.Safari.WebApp")) {
      url = await copySafariWebAppPath(frontmostApp.name);
    }
  }

  if (isEmpty(url)) return url;
  try {
    const formatted = parseURL(url);
    const title = showTabTitle ? (await readsFor(frontmostApp).windowTitle()) + "\n" : "";
    const content = title + formatted;
    if (needsCopy) {
      try {
        if (typeof result === "string") {
          await Clipboard.copy(content);
        } else if (content !== url) {
          await rewriteRadianCopy(result, content);
        }
      } catch (error) {
        await showFailureToast(error, { title: "Could not copy the URL" });
        return null;
      }
    }
    await showSuccessHUD(formatURLHUD(formatted, showHudEmoji !== false, title));
    await customUpdateCommandMetadata(new URL(url).hostname);
  } catch {
    return url;
  }
  return url;
};

const parseURL = (url: string) => {
  if (copyUrlContent === "Original") return url;
  try {
    const parsedUrl = parseUrl(url);
    switch (copyUrlContent) {
      case "Protocol://host/pathname": {
        return parsedUrl.protocol + "://" + parsedUrl.resource + parsedUrl.pathname;
      }
      case "Protocol://host": {
        return parsedUrl.protocol + "://" + parsedUrl.resource;
      }
      case "Host": {
        return parsedUrl.resource;
      }
    }
  } catch (e) {
    captureException(e);
    console.error(e);
  }
  return url;
};

export const customUpdateCommandMetadata = async (content: string) => {
  if (showLastCopy) {
    await updateCommandMetadata({ subtitle: content });
  } else {
    await updateCommandMetadata({ subtitle: "Copy Path" });
  }
};

export const showLoadingHUD = async (title: string) => {
  if (showCopyTip) {
    await showToast({ title: title, style: Toast.Style.Animated });
  }
};

export const showSuccessHUD = async (
  title: string,
  options?: { clearRootSearch?: boolean | undefined; popToRootType?: PopToRootType | undefined } | undefined,
) => {
  if (showCopyTip) {
    await showHUD(title, options);
  }
};

export const showFailureHUD = async (options: Toast.Options) => {
  if (showCopyTip) {
    await showToast(options);
  }
};
