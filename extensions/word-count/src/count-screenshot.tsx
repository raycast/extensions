import { closeMainWindow, showHUD, LaunchProps, LaunchType, open, confirmAlert, Icon } from "@raycast/api";
import { crossLaunchCommand } from "raycast-cross-extension";
import { count } from "./lib/count";
import { formatCount } from "./utils";

type LaunchContext = {
  text?: string;
  error?: string;
};

export default async function Command({ launchContext }: LaunchProps<{ launchContext?: LaunchContext }>) {
  // Callback from ScreenOCR with OCR result
  if (launchContext?.text !== undefined) {
    const text = launchContext.text.trim();

    if (!text) {
      await showHUD("❌ Nothing to count!");
      return;
    }

    const result = count(text, true);
    const stats = [
      formatCount(result.characters, "char"),
      formatCount(result.letters, "letter"),
      formatCount(result.words, "word"),
      formatCount(result.sentences, "sentence"),
      formatCount(result.paragraphs, "paragraph"),
    ];

    await showHUD(`📊 ${stats.join(" · ")}`);
    return;
  }

  // Error from ScreenOCR
  if (launchContext?.error) {
    await showHUD("❌ OCR failed!");
    return;
  }

  // Initial invocation: launch ScreenOCR
  if (process.platform === "win32") {
    await confirmAlert({
      title: "Not Supported on Windows",
      message:
        "Screenshot text recognition requires macOS. This feature uses the ScreenOCR extension which is not available on Windows.",
      icon: Icon.Warning,
      primaryAction: {
        title: "OK",
      },
    });
    return;
  }

  await closeMainWindow();

  try {
    await showHUD("🔍 Processing screenshot...");
    await crossLaunchCommand({
      name: "recognize-text",
      type: LaunchType.Background,
      extensionName: "screenocr",
      ownerOrAuthorName: "huzef44",
    });
  } catch {
    await showHUD("❌ Please install ScreenOCR extension");
    await open(`${process.env.RAYCAST_SCHEME ?? "raycast"}://extensions/huzef44/screenocr`);
  }
}
