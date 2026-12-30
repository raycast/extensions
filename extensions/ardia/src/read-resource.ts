import { call, Profile, tabText } from "./lib";
import { MentionTab, parseTabUri, tabMarkdown } from "./tab-mention";

type Input = {
  /** The `uri` of an item the mention search returned. */
  uri: string;
};

/**
 * Resource provider: an open tab mentioned in AI Chat, as Markdown with the text of its page.
 * Called when the message is sent and whenever the AI reads the tab again. The page is read as it
 * is right now, in the background; a sleeping tab is woken first.
 */
export default async function (input: Input): Promise<string> {
  const id = parseTabUri(input.uri);
  if (!id) throw new Error(`Not an Ardia tab: ${input.uri}`);

  let tab: MentionTab;
  try {
    tab = await call<MentionTab>("tabs.get", { tab: id });
  } catch {
    throw new Error("This tab is no longer open in Ardia.");
  }
  const profiles = await call<Profile[]>("profiles.list").catch(() => [] as Profile[]);
  const profileName = profiles.length > 1 ? profiles.find((p) => p.id === tab.profile)?.name : undefined;

  try {
    return tabMarkdown(tab, { profileName, text: await tabText(id) });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return tabMarkdown(tab, { profileName, unreadable: `The page could not be read: ${reason}` });
  }
}
