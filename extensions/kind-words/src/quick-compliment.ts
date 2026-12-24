import {
  Clipboard,
  closeMainWindow,
  getPreferenceValues,
  type LaunchProps,
  PopToRootType,
  showHUD,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { eligible, isAudience, libraryWith, truncate } from "./lib/compliments";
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

type Props = LaunchProps<{ arguments: Arguments.QuickCompliment }>;

export default async function main(props: Props): Promise<void> {
  try {
    await send(props.arguments.name);
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't get a compliment" });
  }
}

async function send(name: string | undefined): Promise<void> {
  const prefs = getPreferenceValues<Preferences>();
  const audience = isAudience(prefs.audience) ? prefs.audience : "work";

  const [recent, hidden, custom] = await Promise.all([
    getRecent("compliments"),
    readJSON(KEYS.hidden, [], stringList),
    readJSON(KEYS.custom, [], customList),
  ]);

  // Quick follows preferences only; the tone filter in Random Compliment is a browsing choice.
  const pick = pickFresh(eligible(libraryWith(custom), { audience, tone: "any", hidden }), recent);

  if (!pick) {
    await showHUD("Nothing left to pick from. Unhide or add some in Random Compliment.");
    return;
  }

  const text = addressTo(name, pick.text);
  const markSent = () => markRecent("compliments", pick.id).catch(() => undefined);

  if (prefs.primaryAction === "copy") {
    if (!(await tryCopy(text))) return;
    await markSent();
    await showHUD(`Copied: ${truncate(text, 70)}`, { popToRootType: PopToRootType.Immediate }).catch(() => undefined);
    return;
  }
  await closeMainWindow({ popToRootType: PopToRootType.Immediate });
  try {
    await Clipboard.paste(text);
  } catch {
    if (!(await tryCopy(text))) return;
    await markSent();
    await showHUD("Couldn't paste, so it's on your clipboard").catch(() => undefined);
    return;
  }
  await markSent();
}
