import {
  Clipboard,
  closeMainWindow,
  getPreferenceValues,
  type LaunchProps,
  PopToRootType,
  showHUD,
} from "@raycast/api";
import { compliments } from "./data/compliments.schema";
import { eligible, isAudience, truncate, type ComplimentItem } from "./lib/compliments";
import { pickFresh } from "./lib/pick";
import { customList, getRecent, KEYS, markRecent, readJSON, stringList } from "./lib/storage";
import { addressTo } from "./lib/text";

async function tryCopy(text: string): Promise<boolean> {
  try {
    await Clipboard.copy(text);
    return true;
  } catch {
    await showHUD("Couldn't reach the clipboard. Try again.");
    return false;
  }
}

export default async function main(props: LaunchProps<{ arguments: Arguments.QuickCompliment }>): Promise<void> {
  const prefs = getPreferenceValues<Preferences>();
  const audience = isAudience(prefs.audience) ? prefs.audience : "general";

  const [recent, hidden, custom] = await Promise.all([
    getRecent("compliments"),
    readJSON(KEYS.hidden, [], stringList),
    readJSON(KEYS.custom, [], customList),
  ]);

  const all: ComplimentItem[] = [
    ...custom.map((c) => ({ ...c, custom: true })),
    ...compliments.map((c) => ({ ...c, custom: false })),
  ];
  // Quick follows preferences only; the tone filter in Random Compliment is a browsing choice.
  const pick = pickFresh(eligible(all, { audience, tone: "any", hidden }), recent);

  if (!pick) {
    await showHUD("Every compliment is hidden. Unhide some from Random Compliment.");
    return;
  }

  const text = addressTo(props.arguments.name, pick.text);
  const markSent = () => markRecent("compliments", pick.id).catch(() => undefined);

  if (prefs.primaryAction === "copy") {
    if (!(await tryCopy(text))) return;
    await showHUD(`Copied: ${truncate(text, 70)}`, { popToRootType: PopToRootType.Immediate });
    await markSent();
    return;
  }
  await closeMainWindow({ popToRootType: PopToRootType.Immediate });
  try {
    await Clipboard.paste(text);
  } catch {
    if (!(await tryCopy(text))) return;
    await showHUD("Couldn't paste, so it's on your clipboard");
  }
  await markSent();
}
