import { Action, ActionPanel, closeMainWindow, Color, Icon, List } from "@raycast/api";
import { showFailureToast, useCachedPromise, useCachedState } from "@raycast/utils";
import { useEffect } from "react";
import { focusSpace, getSpaces } from "./dia";
import { toAutomationError } from "./find-tab";
import { getProfileColors } from "./profiles";
import { getSpaceTint } from "./utils";
import { isWindows } from "./platform";

async function loadSpaces() {
  const [spaces, colors] = await Promise.all([
    getSpaces().catch((error) => {
      throw toAutomationError(error);
    }),
    getProfileColors().catch(() => undefined),
  ]);
  return { ...spaces, colors };
}

async function switchTo(space: string) {
  try {
    await closeMainWindow();
    // An empty window ID switches the front window; on macOS Dia opens one when it has none
    await focusSpace(space, "", { openWindow: true });
  } catch (error) {
    await showFailureToast(toAutomationError(error), { title: `Could not switch to ${space}` });
  }
}

export default function Command() {
  const { data, isLoading, error, revalidate } = useCachedPromise(loadSpaces, [], {
    failureToastOptions: { title: "Could not read Dia spaces" },
  });
  // Dia lists its spaces only through an open window, so remember them for when it has none
  const [knownSpaces, setKnownSpaces] = useCachedState<string[]>("known-spaces", []);
  useEffect(() => {
    if (data?.names.length) setKnownSpaces(data.names);
  }, [data]);

  const hasWindow = Boolean(data?.names.length);
  // Only macOS can open a window for a remembered space, and only a missing window (not an error) warrants it
  const showKnown = !hasWindow && !error && !isWindows;
  const names = hasWindow ? data!.names : showKnown ? knownSpaces : [];
  // Active tags from the previous run can be stale until the reload finishes
  const activeSpaces = new Set(isLoading ? [] : Object.values(data?.activeByWindow ?? {}));
  const retryActions = (
    <ActionPanel>
      <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
    </ActionPanel>
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search spaces...">
      {isLoading ? null : error ? (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Could not read Dia spaces"
          description={error.message}
          actions={retryActions}
        />
      ) : (
        <List.EmptyView
          icon={Icon.AppWindow}
          title="No Dia window is open"
          description={
            isWindows
              ? "Open a Dia window and try again."
              : "Open a Dia window once so Raycast can learn your spaces, then try again."
          }
          actions={retryActions}
        />
      )}
      <List.Section title={showKnown && !isLoading ? "No Dia window is open. Selecting a space opens one." : undefined}>
        {names.map((name) => (
          <List.Item
            key={name}
            icon={{ source: Icon.CircleFilled, tintColor: getSpaceTint(data?.colors?.[name]) }}
            title={name}
            accessories={activeSpaces.has(name) ? [{ tag: { value: "Active", color: Color.Green } }] : []}
            actions={
              <ActionPanel title={name}>
                <Action title="Switch to Space" icon={Icon.Switch} onAction={() => switchTo(name)} />
                <Action title="Reload Spaces" icon={Icon.ArrowClockwise} onAction={revalidate} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
