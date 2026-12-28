import {
  Clipboard,
  Color,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  LocalStorage,
  MenuBarExtra,
  open,
  openCommandPreferences,
  showHUD,
  Keyboard,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { describeErrors } from "./hooks";
import { FeedError, LoadResult, loadFeeds } from "./sofa/feeds";
import { daysSince, formatDate } from "./sofa/format";
import { buildDataset, shortName } from "./sofa/normalize";
import { Dataset, Family, PlatformId } from "./sofa/types";
import { platformName } from "./sofa/platforms";

/** Major versions listed for the platforms that get their own section. */
const MAX_FAMILIES = 3;
const MAIN_PLATFORMS: PlatformId[] = ["macos", "ios"];
const OTHER_PLATFORMS: PlatformId[] = ["safari", "tvos", "watchos", "visionos"];

const SEEN_KEY = "seen-releases";

/** Family key → signature of the release the user has seen as its latest. */
type Seen = Record<string, string>;

function signature(family: Family): string {
  return `${family.latest.version}|${family.latest.build ?? ""}`;
}

async function readSeen(): Promise<Seen | undefined> {
  const text = await LocalStorage.getItem<string>(SEEN_KEY);
  if (!text) return undefined;
  try {
    return JSON.parse(text) as Seen;
  } catch {
    return undefined;
  }
}

async function markSeen(families: Family[]): Promise<void> {
  const seen = (await readSeen()) ?? {};
  for (const family of families) seen[family.key] = signature(family);
  await LocalStorage.setItem(SEEN_KEY, JSON.stringify(seen));
}

interface MenuData {
  dataset?: Dataset;
  /** Families whose latest release changed since the user last looked */
  fresh: Family[];
  errors: FeedError[];
}

async function load(force: boolean): Promise<MenuData> {
  return buildMenuData(await loadFeeds({ force }));
}

async function buildMenuData(result: LoadResult): Promise<MenuData> {
  if (Object.keys(result.feeds).length === 0) return { fresh: [], errors: result.errors };
  const dataset = buildDataset(result.feeds, result.summary);

  const seen = await readSeen();
  if (!seen) {
    // First run: everything counts as seen, otherwise every version would be marked as new.
    await markSeen(dataset.families);
    return { dataset, fresh: [], errors: result.errors };
  }
  const fresh = dataset.families.filter((family) => seen[family.key] !== signature(family));
  return { dataset, fresh, errors: result.errors };
}

function ageText(family: Family): string {
  const days = daysSince(family.latest.releaseDate);
  return days === undefined ? "" : days === 0 ? "today" : `${days}d ago`;
}

function FamilyItem(props: {
  family: Family;
  isFresh: boolean;
  titlePrefix?: string;
  onSeen: (family: Family) => Promise<void>;
}) {
  const { family } = props;
  const release = family.latest;
  const exploited = release.exploitedCount;
  return (
    <MenuBarExtra.Item
      title={`${props.titlePrefix ?? ""}${shortName(release)}`}
      subtitle={ageText(family)}
      icon={
        props.isFresh
          ? { source: Icon.Dot, tintColor: Color.Orange }
          : exploited > 0
            ? { source: Icon.Bug, tintColor: Color.Red }
            : Icon.CheckCircle
      }
      tooltip={[
        release.build ? `Build ${release.build}` : "",
        release.releaseDate ? `released ${formatDate(release.releaseDate)}` : "",
        `${release.cves.length} CVEs fixed${exploited > 0 ? `, ${exploited} actively exploited` : ""}`,
      ]
        .filter(Boolean)
        .join(" · ")}
      onAction={async () => {
        if (release.securityInfo) await open(release.securityInfo);
        if (props.isFresh) await props.onSeen(family);
      }}
    />
  );
}

function titleOf(dataset: Dataset | undefined, preferences: Preferences.MenuBar): string | undefined {
  if (!dataset || preferences.menuBarTitle === "none") return undefined;
  const family = dataset.families.find((entry) => entry.platform === preferences.menuBarTitle);
  if (!family) return undefined;
  const days = daysSince(family.latest.releaseDate);
  return preferences.showReleaseAge && days !== undefined
    ? `${family.latest.version} · ${days}d`
    : family.latest.version;
}

async function openCommand(name: string) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch {
    await showHUD("Enable the command in Raycast's settings first");
  }
}

export default function Command() {
  const preferences = getPreferenceValues<Preferences.MenuBar>();
  const { data, isLoading, mutate } = usePromise(load, [false]);
  const dataset = data?.dataset;
  const fresh = data?.fresh ?? [];
  const freshKeys = new Set(fresh.map((family) => family.key));

  // The handlers return their promise: Raycast keeps a menu bar command alive until an action has finished.
  const onSeen = async (families: Family[]) => {
    const keys = new Set(families.map((family) => family.key));
    await mutate(markSeen(families), {
      optimisticUpdate: (current) => ({
        errors: [],
        ...current,
        fresh: (current?.fresh ?? []).filter((family) => !keys.has(family.key)),
      }),
      shouldRevalidateAfter: false,
    });
  };

  const reload = async () => {
    const result = await loadFeeds({ force: true });
    if (result.errors.length > 0) await showHUD(`Reload failed: ${describeErrors(result.errors)}`);
    const next = await buildMenuData(result);
    // mutate only shows new data through optimisticUpdate (or a revalidation, which would load the feeds again).
    await mutate(Promise.resolve(next), { optimisticUpdate: () => next, shouldRevalidateAfter: false });
  };

  const familiesOf = (platform: PlatformId) =>
    (dataset?.families ?? []).filter((family) => family.platform === platform);
  const others = OTHER_PLATFORMS.map((platform) => familiesOf(platform)[0]).filter(
    (family): family is Family => family !== undefined,
  );
  const betas = dataset?.betas ?? [];
  const lastCheck = dataset?.lastCheck.macos ?? Object.values(dataset?.lastCheck ?? {})[0];

  return (
    <MenuBarExtra
      isLoading={isLoading}
      icon={fresh.length > 0 ? { source: Icon.ArrowDownCircleFilled, tintColor: Color.Orange } : Icon.ArrowDownCircle}
      title={titleOf(dataset, preferences)}
      tooltip={
        fresh.length > 0
          ? `New: ${fresh.map((family) => shortName(family.latest)).join(", ")}`
          : "SOFA – latest Apple software releases"
      }
    >
      {!dataset && !isLoading && (
        <MenuBarExtra.Section title="Could not load the SOFA feeds">
          <MenuBarExtra.Item title={describeErrors(data?.errors ?? []) || "No data"} />
        </MenuBarExtra.Section>
      )}

      {fresh.length > 0 && (
        <MenuBarExtra.Section title="New Since You Last Looked">
          {fresh.map((family) => (
            <FamilyItem
              key={family.key}
              family={family}
              isFresh
              titlePrefix="New: "
              onSeen={(entry) => onSeen([entry])}
            />
          ))}
          <MenuBarExtra.Item title="Mark All as Seen" icon={Icon.Checkmark} onAction={() => onSeen(fresh)} />
        </MenuBarExtra.Section>
      )}

      {MAIN_PLATFORMS.map((platform) => {
        const families = familiesOf(platform).slice(0, MAX_FAMILIES);
        if (families.length === 0) return null;
        return (
          <MenuBarExtra.Section key={platform} title={platformName(platform)}>
            {families.map((family) => (
              <FamilyItem
                key={family.key}
                family={family}
                isFresh={freshKeys.has(family.key)}
                onSeen={(entry) => onSeen([entry])}
              />
            ))}
          </MenuBarExtra.Section>
        );
      })}

      {others.length > 0 && (
        <MenuBarExtra.Section title="Other Platforms">
          {others.map((family) => (
            <FamilyItem
              key={family.key}
              family={family}
              isFresh={freshKeys.has(family.key)}
              onSeen={(entry) => onSeen([entry])}
            />
          ))}
        </MenuBarExtra.Section>
      )}

      {preferences.showBetas && betas.length > 0 && (
        <MenuBarExtra.Section title="Betas">
          {betas.map((beta) => {
            const days = daysSince(beta.released);
            const text = `${beta.version}${beta.build ? ` (${beta.build})` : ""}`;
            return (
              <MenuBarExtra.Item
                key={beta.platform}
                title={beta.name}
                subtitle={days === undefined ? "" : days === 0 ? "today" : `${days}d ago`}
                icon={Icon.Hammer}
                tooltip={`Build ${beta.build ?? "unknown"} · click to copy version and build`}
                onAction={async () => {
                  await Clipboard.copy(text);
                  await showHUD(`Copied ${text}`);
                }}
              />
            );
          })}
        </MenuBarExtra.Section>
      )}

      {dataset?.xprotect?.config && (
        <MenuBarExtra.Section title="XProtect">
          <MenuBarExtra.Item
            title={`XProtect ${dataset.xprotect.config}`}
            subtitle={formatDate(dataset.xprotect.releaseDate)}
            icon={Icon.Shield}
            tooltip="Copy the XProtect version"
            onAction={async () => {
              await Clipboard.copy(dataset.xprotect?.config ?? "");
              await showHUD("Copied XProtect version");
            }}
          />
        </MenuBarExtra.Section>
      )}

      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Browse Releases" icon={Icon.List} onAction={() => openCommand("releases")} />
        <MenuBarExtra.Item
          title="Search CVEs"
          icon={Icon.MagnifyingGlass}
          onAction={() => openCommand("search-cves")}
        />
        <MenuBarExtra.Item title="Plan macOS Update" icon={Icon.Calendar} onAction={() => openCommand("plan-update")} />
        <MenuBarExtra.Item
          title="Model Compatibility"
          icon={Icon.Devices}
          onAction={() => openCommand("model-compatibility")}
        />
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title={lastCheck ? `SOFA checked Apple on ${formatDate(lastCheck)}` : undefined}>
        <MenuBarExtra.Item
          title="Reload Feeds"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={reload}
        />
        <MenuBarExtra.Item title="Configure…" icon={Icon.Gear} onAction={openCommandPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
