import { closeMainWindow, getSelectedFinderItems, showHUD } from "@raycast/api";
import { decode, decodeClipboard } from "swift:../swift";
import { COPY, IMAGE_FILE_PATTERN } from "./constants";
import { errorText, present } from "./scan";

const fromFinder = async () => {
  const items = await getSelectedFinderItems().catch(() => []);
  const images = items.filter((item) => IMAGE_FILE_PATTERN.test(item.path));
  if (images.length === 0) return undefined;
  const values = await Promise.all(images.map((image) => decode(image.path)));
  return [...new Set(values.flat())];
};

const Command = async () => {
  await closeMainWindow();
  try {
    const values = (await decodeClipboard()) ?? (await fromFinder());
    if (!values) return showHUD(COPY.noImage);
    await present(values, COPY.nothingInImage);
  } catch (error) {
    await showHUD(errorText(error));
  }
};

export default Command;
