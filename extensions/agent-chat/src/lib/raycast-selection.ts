import {
  Clipboard,
  getFrontmostApplication,
  getSelectedText,
} from "@raycast/api";
import { createSelectionService } from "./selection";

export const raycastSelection = createSelectionService({
  activeApplication: async () => {
    const app = await getFrontmostApplication();
    // If Raycast itself is reported, the original editing target is not verifiable.
    return app.bundleId === "com.raycast.macos" ? undefined : app;
  },
  selectedText: getSelectedText,
  paste: (text) => Clipboard.paste(text),
});
