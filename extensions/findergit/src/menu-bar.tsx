import {
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  open,
  openCommandPreferences,
  showHUD,
} from "@raycast/api";
import { useCachedState, usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { iconOf } from "./components/look";
import { Repository } from "./lib/documents";
import { asFailure, DOWNLOAD_URL, explain, FinderGitFailure, wayOut } from "./lib/failure";
import { openFinderGit, openInFinderGit, Reading, readRepositories } from "./lib/findergit";
import { folderOf, foldersOfNamesakes, isUncounted, nameOf, sorted, whatWaits } from "./lib/repos";
import { cleanFolder, count, moment, nowSeconds, timeOfDay } from "./lib/text";

/** How many are named; the rest are counted. */
const NAMED = 12;

/** The menu bar never draws a failure as an empty list: it is a value like the other. */
const load = (): Promise<Reading | FinderGitFailure> => readRepositories().catch(asFailure);

/** How many wait, null when that is not known now, and when it was so. */
type Tally = { waiting: number | null; at: number };
const NONE: Tally = { waiting: null, at: 0 };
/** Two of this command's intervals. */
const LATELY = 10 * 60;

/** What an item does. Its failure is said in a HUD: a menu has no window for a toast. */
async function orSay(act: () => Promise<unknown>, failure?: string) {
  try {
    await act();
  } catch (error) {
    await showHUD(failure ?? explain(asFailure(error)).title);
  }
}

const search = () =>
  orSay(() => launchCommand({ name: "repositories", type: LaunchType.UserInitiated }), "Could Not Open the Command");

const show = ({ path, changes }: Repository) =>
  orSay(() => openInFinderGit(path, changes !== null && changes > 0 ? "changes" : undefined));

const openApp = () => orSay(openFinderGit, "Could Not Open FinderGit");

function tooltipOf(
  failure: FinderGitFailure | null,
  reading: Reading | null,
  known: number | null,
  uncounted: number,
): string {
  if (failure) return explain(failure).title;
  if (reading && !reading.live) {
    return `FinderGit has not followed your repositories since ${moment(reading.asOf, nowSeconds())}`;
  }
  if (known) return `${count(known, "repository has", "repositories have")} something to commit, push or pull`;
  // the last zero, while the next answer is read: it may have had a repository with no remote branch
  if (!reading) return "FinderGit";
  if (known === 0 && uncounted > 0) {
    return `Nothing counted to commit, push or pull; ${count(uncounted, "repository has", "repositories have")} no remote branch`;
  }
  if (known === 0) return "Nothing to commit, push or pull in your repositories";
  return "FinderGit has not read all your repositories yet";
}

export default function Command() {
  const { onlyWhenWaiting } = getPreferenceValues<Preferences.MenuBar>();
  const { data, isLoading } = usePromise(load, []);
  const failure = data instanceof FinderGitFailure ? data : null;
  const reading = data && !(data instanceof FinderGitFailure) ? data : null;
  const { waiting, unread } = sorted(reading?.repositories ?? []);
  // what was never pushed from these is in no number: said beside it, as in the list. They do not keep
  // the icon there, or one repository that lives only on this Mac would for ever
  const uncounted = (reading?.repositories ?? []).filter(isUncounted).length;

  // "nothing waiting" is said only when every repository could be counted
  const unsure = unread.length > 0 || uncounted > 0;
  const age = reading ? moment(reading.asOf, nowSeconds()) : "";

  // the number the menu bar already has stays while the next is read, or it would blink at every
  // interval; not one from before the Mac slept
  const [last, setLast] = useCachedState("menu-bar.last", NONE);
  // a number has no room to say its age: there is one only while FinderGit follows the repositories.
  // And no zero while one is not read yet, as just after FinderGit starts
  const live = !reading?.live || (waiting.length === 0 && unread.length > 0) ? null : waiting.length;
  const known = data ? live : nowSeconds() - last.at < LATELY ? last.waiting : null;
  useEffect(() => {
    if (data) setLast({ waiting: live, at: nowSeconds() });
  }, [data, live, setLast]);

  // only once it has its answer: `isLoading` is what keeps Raycast from unloading the command before.
  // It stays when that is not known: an icon that went away would say that nothing waits
  if (onlyWhenWaiting && known === 0 && !isLoading) return null;

  return (
    <MenuBarExtra
      // not known and nothing waiting are both without a number, and must not look the same
      icon={known === null && (data || last.at > 0) ? Icon.QuestionMarkCircle : Icon.Folder}
      title={known ? String(known) : undefined}
      tooltip={tooltipOf(failure, reading, known, uncounted)}
      isLoading={isLoading}
    >
      {failure && <FailureItems failure={failure} />}
      {reading && !reading.live && (
        <MenuBarExtra.Section>
          <MenuBarExtra.Item
            title="Open FinderGit to Follow Them Now"
            icon={Icon.Clock}
            tooltip="No window of FinderGit is open: below is how the repositories stood when the last one closed."
            onAction={openApp}
          />
        </MenuBarExtra.Section>
      )}
      {reading && (waiting.length > 0 || !unsure) && (
        <MenuBarExtra.Section title={reading.live ? "Waiting for You" : `As They Stood, ${age}`}>
          {waiting.length === 0 && (
            <MenuBarExtra.Item title={reading.live ? "Nothing Is Waiting" : "Nothing Was Waiting"} />
          )}
          <WaitingItems waiting={waiting} all={reading.repositories} />
          {waiting.length > NAMED && <MenuBarExtra.Item title={`${waiting.length - NAMED} More…`} onAction={search} />}
        </MenuBarExtra.Section>
      )}
      {reading && unsure && (
        <MenuBarExtra.Section title={reading.live || waiting.length > 0 ? "Not Counted" : `Not Counted, ${age}`}>
          {unread.length > 0 && (
            <MenuBarExtra.Item title={`${count(unread.length, "Repository", "Repositories")} Not Read Yet`} />
          )}
          {uncounted > 0 && (
            <MenuBarExtra.Item title={`${count(uncounted, "Repository", "Repositories")} With No Remote Branch`} />
          )}
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Search Repositories" icon={Icon.MagnifyingGlass} onAction={search} />
        {failure?.kind !== "missing" && (
          <MenuBarExtra.Item title="Open FinderGit" icon={Icon.AppWindow} onAction={openApp} />
        )}
        <MenuBarExtra.Item title="Settings…" icon={Icon.Gear} onAction={() => openCommandPreferences()} />
      </MenuBarExtra.Section>
      {reading?.live && (
        // the hour and not "just now": an open menu shows what was drawn, whenever that was
        <MenuBarExtra.Section>
          <MenuBarExtra.Item title={`As of ${timeOfDay(reading.readAt)}`} />
        </MenuBarExtra.Section>
      )}
    </MenuBarExtra>
  );
}

/** Two items that read the same would answer to one click: namesakes say their folder. */
function WaitingItems({ waiting, all }: { waiting: Repository[]; all: Repository[] }) {
  const folders = foldersOfNamesakes(all);
  return waiting.slice(0, NAMED).map((repository) => {
    const folder = folders.get(repository.path);
    return (
      <MenuBarExtra.Item
        key={repository.path}
        icon={iconOf(repository)}
        title={folder ? `${nameOf(repository)}, in ${cleanFolder(folder, 60)}` : nameOf(repository)}
        subtitle={whatWaits(repository)}
        tooltip={folderOf(repository)}
        onAction={() => show(repository)}
      />
    );
  });
}

function FailureItems({ failure }: { failure: FinderGitFailure }) {
  const { title, text } = explain(failure);
  return (
    <MenuBarExtra.Section>
      <MenuBarExtra.Item title={title} icon={Icon.Info} tooltip={text} />
      {wayOut(failure) === "download" && (
        <MenuBarExtra.Item
          title="Download FinderGit"
          icon={Icon.Download}
          onAction={() => orSay(() => open(DOWNLOAD_URL), "Could Not Open the Page")}
        />
      )}
    </MenuBarExtra.Section>
  );
}
