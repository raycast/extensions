import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Icon,
  LaunchType,
  Toast,
  Widget,
  confirmAlert,
  launchCommand,
  showToast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { ALL_TWEAKS } from "../tweaks";
import { CATEGORY_META } from "../types";
import type { MyTweaksContext, TweakState } from "../types";
import { applyTweak, getAllTweakStates, getCommandString, resetTweak } from "../utils/defaults";
import { formatValue } from "../utils/format";
import { MORE_ID, READ_BUDGET_MS, emptyState, flip, sameStates, valueTooltip, widgetRows } from "../utils/widget-model";

/**
 * A visible card reads every default again this often, for a change made outside Raycast. A read
 * costs about 0.85 s of CPU across its 129 `defaults` processes, so twice a minute at most.
 */
const REREAD_MS = 30 * 1000;

function openMyTweaks(select?: string) {
  const context: MyTweaksContext | undefined = select ? { select } : undefined;
  return launchCommand({ name: "my-tweaks", type: LaunchType.UserInitiated, context });
}

function browseTweaks() {
  return launchCommand({ name: "browse-tweaks", type: LaunchType.UserInitiated });
}

const restartNote = (tweak: TweakState) =>
  tweak.requiresRestart ? ` ${tweak.requiresRestart} will be restarted.` : "";

/**
 * Switch a boolean tweak as the menu bar does, with Browse Tweaks' confirmation for a moderate-risk
 * one. A modified switch can only go back to its default, so its row leaves the card.
 */
async function flipTweak(tweak: TweakState) {
  const { value, label } = flip(tweak);
  if (tweak.risk === "moderate") {
    const confirmed = await confirmAlert({
      title: `${label} "${tweak.title}"?`,
      message: `This setting is marked as moderate risk.${restartNote(tweak)}`,
      primaryAction: { title: label, style: Alert.ActionStyle.Default },
    });
    if (!confirmed) return;
  }
  try {
    applyTweak(tweak, value);
    await showToast({
      style: Toast.Style.Success,
      title: `${tweak.title}: ${label}d`,
      message: tweak.requiresRestart ? `${tweak.requiresRestart} restarted` : undefined,
    });
  } catch (error) {
    await showFailureToast(error, { title: "Failed to apply tweak" });
  }
}

/** Put a tweak back to its default, after the same confirmation as My Tweaks and Browse Tweaks. */
async function resetToDefault(tweak: TweakState) {
  const confirmed = await confirmAlert({
    title: `Reset "${tweak.title}"?`,
    message: `This will revert to the system default value.${restartNote(tweak)}`,
    primaryAction: { title: "Reset", style: Alert.ActionStyle.Destructive },
  });
  if (!confirmed) return;
  try {
    resetTweak(tweak);
    await showToast({ style: Toast.Style.Success, title: `${tweak.title}: Reset to default` });
  } catch (error) {
    await showFailureToast(error, { title: "Failed to reset tweak" });
  }
}

/**
 * The tweaks that differ from their macOS default, as the menu bar lists them: a click opens the
 * tweak in My Tweaks; after Copy Defaults Command, an action switches a boolean one or resets any other. The card
 * never writes a default on its own: previews run it without actions, and every change waits for
 * the action the user picked.
 */
export default function ModifiedTweaks() {
  // undefined until a read comes back: an empty card must not claim nothing is modified
  const [modified, setModified] = useState<TweakState[]>();
  const [isLoading, setIsLoading] = useState(true);
  const live = useRef(true);
  const latest = useRef(0);
  const reading = useRef(0);

  /**
   * Only the latest read lands: a timer read begun before an action's write would show the old value.
   * And only the latest ends the loading: a snapshot run stops at its first render with
   * `isLoading={false}`, and an effect run twice (seen in development, 2026-12-11) left a superseded
   * first read to end it with nothing read.
   */
  const read = useCallback(async () => {
    const mine = ++latest.current;
    reading.current++;
    try {
      const states = await getAllTweakStates(ALL_TWEAKS);
      if (!live.current || mine !== latest.current) return;
      const next = states.filter((t) => t.isModified);
      // keep the render when nothing changed: a new one would expire the action the user is about to pick
      setModified((current) => (current && sameStates(current, next) ? current : next));
    } catch (error) {
      console.error("[Widget] Reading the tweaks failed:", error);
    } finally {
      reading.current--;
      if (live.current && mine === latest.current) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    live.current = true;
    read();
    // a read past the budget ends the loading with nothing read; it still lands when it ends
    const budget = setTimeout(() => {
      if (live.current) setIsLoading(false);
    }, READ_BUDGET_MS);
    // a card left open stays mounted: read again for a change made in Terminal or System Settings
    // a slow read is never superseded by the timer, or a card whose reads outlast the period would never update
    const timer = setInterval(() => {
      if (reading.current === 0) read();
    }, REREAD_MS);
    return () => {
      live.current = false;
      clearTimeout(budget);
      clearInterval(timer);
    };
  }, [read]);

  /**
   * Every action ends with a fresh read, so the card shows the value it left behind. The action does
   * not wait for it: a slow read could pass Raycast's 30 s limit for an action, after the change is made.
   */
  const thenRead = (change: (tweak: TweakState) => Promise<void>, tweak: TweakState) => async () => {
    await change(tweak);
    void read();
  };

  const { rows, more } = widgetRows(modified ?? []);
  const empty = emptyState(modified !== undefined, isLoading);

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {rows.length > 0 && <Action title="Open My Tweaks" icon={Icon.List} onAction={() => openMyTweaks()} />}
          <Action title="Browse All Tweaks" icon={Icon.MagnifyingGlass} onAction={browseTweaks} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
      {rows.map((tweak) => {
        const category = CATEGORY_META[tweak.category];
        const toggle = tweak.type === "boolean" ? flip(tweak) : undefined;
        return (
          <Widget.List.Item
            key={tweak.id}
            id={tweak.id}
            title={tweak.title}
            icon={{ value: category.icon, tooltip: `${category.title} · ${tweak.description}` }}
            accessories={[{ text: formatValue(tweak), tooltip: valueTooltip(tweak) }]}
            actions={
              <ActionPanel>
                <Action title="Open in My Tweaks" icon={Icon.List} onAction={() => openMyTweaks(tweak.id)} />
                <Action
                  title="Copy Defaults Command"
                  icon={Icon.Clipboard}
                  onAction={async () => {
                    const cmd = getCommandString(tweak, tweak.currentValue);
                    await Clipboard.copy(cmd);
                    await showToast({ title: "Copied", message: cmd });
                  }}
                />
                {toggle ? (
                  <Action
                    title={`${toggle.label} ${tweak.title}`}
                    icon={toggle.value ? Icon.CheckCircle : Icon.XMarkCircle}
                    onAction={thenRead(flipTweak, tweak)}
                  />
                ) : (
                  <Action
                    title="Reset to Default"
                    icon={Icon.ArrowCounterClockwise}
                    style={Action.Style.Destructive}
                    onAction={thenRead(resetToDefault, tweak)}
                  />
                )}
              </ActionPanel>
            }
          />
        );
      })}
      {more > 0 && (
        <Widget.List.Item
          key={MORE_ID}
          id={MORE_ID}
          title={`${more} more`}
          subtitle="in My Tweaks"
          icon={Icon.Ellipsis}
          actions={
            <ActionPanel>
              <Action title="Open My Tweaks" icon={Icon.List} onAction={() => openMyTweaks()} />
            </ActionPanel>
          }
        />
      )}
    </Widget.List>
  );
}
