import { basename } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  List,
  LocalStorage,
  open,
  openCommandPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, useCachedState, usePromise } from "@raycast/utils";
import { describeVideos, explainEmpty, explainUnreadable } from "./lib/describe.ts";
import {
  type Destination,
  findForecast,
  readableVideos,
  reportedServices,
  runForecast,
  type Verdict,
} from "./lib/forecast.ts";
import { formatDuration } from "./lib/format.ts";
import { automationSettingsURL, FinderAccessError, hasChanged, readSelection } from "./lib/selection.ts";
import { targetIcon } from "./lib/logos.ts";
import { convert, downloadURL, findTinyClip, helperPath, notInstalled, openChooser } from "./lib/tinyclip.ts";
import {
  commonServices,
  listTargets,
  parseSize,
  type Service,
  type Target,
  targetKey,
  targetTitle,
} from "./lib/targets.ts";

const lastUsedKey = "last-used";

const verdictTags: Record<Verdict, { value: string; color: Color }> = {
  good: { value: "Looks good", color: Color.Green },
  soft: { value: "A bit soft", color: Color.Yellow },
  poor: { value: "Blocky", color: Color.Orange },
  unusable: { value: "Too long", color: Color.Red },
};

export default function CompressVideo() {
  const [searchText, setSearchText] = useState("");
  const {
    data: launch,
    error: launchError,
    isLoading: isLaunching,
    revalidate,
  } = usePromise(prepare, [], {
    failureToastOptions: { title: "Couldn't look for videos" },
  });
  const { tinyclip, lastUsed, listedSize } = launch ?? {};
  const selection = launch?.selection ?? { videos: [], others: [], fromClipboard: false };

  const size = parseSize(searchText) ?? listedSize;
  const { forecast, services, isForecasting } = useForecast(tinyclip && helperPath(tinyclip), selection.videos, size);

  const unreadable = forecast?.problems ?? [];
  const readable = readableVideos(selection.videos, forecast);
  const sendable = { ...selection, videos: readable };

  async function handOff(send: () => Promise<void>) {
    let changed: boolean;
    try {
      // Raycast can bring back this view after it was hidden, with a selection from earlier.
      changed = await hasChanged(selection);
    } catch (error) {
      if (error instanceof FinderAccessError) {
        await showFailureToast(error, {
          title: error.title,
          primaryAction: { title: "Open Automation Settings", onAction: () => open(automationSettingsURL) },
        });
      } else {
        await showFailureToast(error, { title: "Couldn't check the current selection" });
      }
      return;
    }
    if (changed) {
      revalidate();
      await showToast({
        style: Toast.Style.Failure,
        title: "The selection changed",
        message: "Check the list and choose again.",
      });
      return;
    }
    try {
      await send();
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't open TinyClip" });
    }
  }

  function renderEmptyView() {
    if (isLaunching) return null;
    if (!launch) {
      const isFinderAccess = launchError instanceof FinderAccessError;
      return (
        <List.EmptyView
          icon={Icon.Warning}
          title={isFinderAccess ? launchError.title : "Couldn't look for videos"}
          description={
            isFinderAccess
              ? launchError.message
              : launchError instanceof Error && launchError.message
                ? launchError.message
                : "Raycast couldn't read the Finder selection or the clipboard."
          }
          actions={
            <ActionPanel>
              {isFinderAccess && (
                <Action
                  title="Open Automation Settings"
                  icon={Icon.Gear}
                  onAction={() => open(automationSettingsURL)}
                />
              )}
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      );
    }
    if (!tinyclip) {
      return (
        <List.EmptyView
          icon={Icon.Download}
          title={notInstalled.title}
          description={notInstalled.message}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Download TinyClip" url={downloadURL} />
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      );
    }
    const problem = explainEmpty(selection) ?? (readable.length === 0 ? explainUnreadable(unreadable) : undefined);
    if (problem) {
      return (
        <List.EmptyView
          icon={Icon.Video}
          title={problem.title}
          description={problem.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      );
    }
    return <List.EmptyView title="No destination matches" description="Type a size in megabytes, such as 30." />;
  }

  return (
    <List
      isLoading={isLaunching || isForecasting}
      searchBarPlaceholder="Choose a destination or type a size in MB"
      onSearchTextChange={setSearchText}
    >
      {renderEmptyView()}
      {tinyclip && readable.length > 0 && (
        <List.Section {...describeVideos(sendable, forecast)}>
          {listTargets(services, searchText, { size: listedSize, lastUsed }).map((target) => (
            <TargetItem
              key={targetKey(target)}
              target={target}
              forecast={findForecast(forecast, target)}
              isShared={readable.length > 1}
              onConvert={() =>
                handOff(async () => {
                  await LocalStorage.setItem(lastUsedKey, targetKey(target));
                  await convert(tinyclip, sendable, target);
                })
              }
              onOpen={() => handOff(() => openChooser(tinyclip, sendable))}
            />
          ))}
        </List.Section>
      )}
      {readable.length > 0 && !searchText && (
        <List.Section title="Skipped">
          {unreadable.map(({ path, message }) => (
            <SkippedItem key={path} path={path} reason={message} />
          ))}
          {selection.others.map((path) => (
            <SkippedItem key={path} path={path} reason="Not a video" />
          ))}
        </List.Section>
      )}
    </List>
  );
}

function TargetItem(props: {
  target: Target;
  forecast?: Destination;
  /** Several videos share this row, and each gets the limit to itself. */
  isShared: boolean;
  onConvert: () => void;
  onOpen: () => void;
}) {
  const { target, forecast, isShared } = props;
  const limit = typeof target !== "number" && forecast ? `${forecast.megabytes} MB` : "";
  return (
    <List.Item
      icon={targetIcon(target)}
      title={targetTitle(target)}
      subtitle={isShared ? `${limit} each`.trim() : limit}
      accessories={forecast && forecastAccessories(forecast)}
      actions={
        <ActionPanel>
          <Action title="Compress" icon={Icon.Clipboard} onAction={props.onConvert} />
          <Action title="Open in TinyClip" icon={Icon.AppWindow} onAction={props.onOpen} />
        </ActionPanel>
      }
    />
  );
}

function SkippedItem({ path, reason }: { path: string; reason: string }) {
  return (
    <List.Item
      icon={{ source: Icon.Warning, tintColor: Color.Orange }}
      title={basename(path)}
      subtitle={reason}
      actions={
        <ActionPanel>
          <Action.ShowInFinder path={path} />
        </ActionPanel>
      }
    />
  );
}

async function prepare() {
  const [tinyclip, selection, lastUsed] = await Promise.all([
    findTinyClip(),
    readSelection(),
    LocalStorage.getItem<string>(lastUsedKey),
  ]);
  return { tinyclip, selection, lastUsed, listedSize: (await readPreferredSize()) ?? parseSize(lastUsed ?? "") };
}

/** The size set in the command's settings, which are free text. */
async function readPreferredSize(): Promise<number | undefined> {
  const text = getPreferenceValues<Preferences.CompressVideo>().size?.trim();
  if (!text) return undefined;
  const size = parseSize(text);
  if (size === undefined) {
    await showToast({
      style: Toast.Style.Failure,
      title: `"${text}" isn't a size TinyClip can use`,
      message: "Enter a number of megabytes in this command's settings, such as 15.",
      primaryAction: { title: "Open Settings", onAction: () => openCommandPreferences() },
    });
  }
  return size;
}

function useForecast(helper: string | undefined, videos: string[], size: number | undefined) {
  const abortable = useRef<AbortController>(null);
  // Kept from last time, so the whole list is there before the helper answers.
  const [services, setServices] = useCachedState<Service[]>("services", Object.values(commonServices));
  const { data, isLoading } = usePromise(
    async (helper: string, videos: string[], size: number | undefined) => ({
      videos,
      forecast: await runForecast(helper, videos, size, abortable.current?.signal),
    }),
    [helper ?? "", videos, size],
    {
      abortable,
      execute: helper !== undefined && videos.length > 0,
      onData: ({ forecast }) => {
        const reported = reportedServices(forecast);
        if (reported.length > 0) setServices(reported);
      },
      failureToastOptions: {
        title: "Couldn't check how it will look",
        primaryAction: { title: "Download Latest TinyClip", onAction: () => open(downloadURL) },
      },
    },
  );
  // usePromise keeps the previous result while it loads. That is right for a new size, not for new videos.
  const forecast = data && isDeepStrictEqual(data.videos, videos) ? data.forecast : undefined;
  return { forecast, services, isForecasting: isLoading };
}

function forecastAccessories(forecast: Destination): List.Item.Accessory[] {
  if (forecast.alreadyFits) return [{ tag: { value: "Already fits", color: Color.Green } }];
  const tooltip = `Looks good for up to ${formatDuration(forecast.goodFor)} of video`;
  return [{ text: forecast.resolution }, { tag: verdictTags[forecast.verdict], tooltip }];
}
