import { Action, ActionPanel, closeMainWindow, Detail, Keyboard, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useCallback, useState } from "react";

import { configuredStep, FAILURE_ACTION_TITLES, runFailureAction, showMediaKeyError } from "../lib/feedback";
import {
  describeFailure,
  StepPreferenceError,
  type FailureAction,
  type MediaKeyKind,
  type MediaKeyName,
} from "../lib/media-keys";
import { getControlState, MonitorControlError, sendMediaKey } from "../lib/monitor-control";
import { displayLabel, formatPercent, formatStep, sliderBar, stepValue } from "../lib/slider";
import { SliderInput } from "../lib/slider-input";

async function loadSlider(kind: MediaKeyKind) {
  const adjustment = configuredStep(kind);
  return { info: await getControlState(kind), adjustment };
}

interface Guidance {
  title: string;
  message: string;
  action?: FailureAction;
}

function GuidanceDetail({ guidance, onReload }: { guidance: Guidance; onReload: () => void }) {
  const action = guidance.action;
  return (
    <Detail
      markdown={`# ${guidance.title}\n\n${guidance.message}`}
      actions={
        <ActionPanel>
          {action ? <Action title={FAILURE_ACTION_TITLES[action]} onAction={() => runFailureAction(action)} /> : null}
          <Action title="Try Again" shortcut={Keyboard.Shortcut.Common.Refresh} onAction={onReload} />
        </ActionPanel>
      }
    />
  );
}

export function ControlSlider({ kind }: { kind: MediaKeyKind }) {
  const title = kind === "brightness" ? "Brightness" : "Volume";
  const [value, setValue] = useState<number | null>(null);
  const [needsReload, setNeedsReload] = useState(false);
  const [input] = useState(() => new SliderInput());
  const {
    data: view,
    error,
    isLoading,
    revalidate,
  } = usePromise(loadSlider, [kind], {
    onData({ info }) {
      setValue(info.value);
      setNeedsReload(false);
    },
    // The setup view below provides recovery actions for each error.
    onError: () => {},
  });

  const applyStep = useCallback(
    async (direction: -1 | 1) => {
      if (!view || needsReload) return;
      const previous = value;
      const { displayId } = view.info;
      if (previous !== null) setValue(stepValue(previous, direction, view.adjustment.amount));

      const name: MediaKeyName =
        kind === "brightness"
          ? direction > 0
            ? "brightnessUp"
            : "brightnessDown"
          : direction > 0
            ? "volumeUp"
            : "volumeDown";

      try {
        const outcome = await sendMediaKey(name, { ...view.adjustment, displayId });
        setValue(outcome.value ?? previous);
      } catch (error) {
        setValue(previous);
        // A held key must not send more global events after a failed confirmation.
        setNeedsReload(true);
        await showMediaKeyError(error);
      }
    },
    [kind, value, view, needsReload],
  );

  const reload = () => input.reload(revalidate);

  const nudge = useCallback(
    (direction: -1 | 1) => {
      void input.press(direction, applyStep);
    },
    [input, applyStep],
  );

  if (isLoading) {
    return <Detail isLoading markdown={`# ${title}\n\nLoading…`} />;
  }

  if (error instanceof StepPreferenceError) {
    return (
      <Detail
        markdown={`# Invalid ${title} Step Size\n\n${error.message}`}
        actions={
          <ActionPanel>
            <Action title="Open Extension Preferences" onAction={openExtensionPreferences} />
            <Action title="Reload" shortcut={Keyboard.Shortcut.Common.Refresh} onAction={reload} />
          </ActionPanel>
        }
      />
    );
  }

  if (error || !view) {
    const guidance: Guidance =
      error instanceof MonitorControlError
        ? describeFailure(error.code, kind)
        : { title: "Could Not Read Display State", message: "Check MonitorControl and try again." };
    return <GuidanceDetail guidance={guidance} onReload={reload} />;
  }

  const { info } = view;
  const blocker: Guidance | null = !info.mediaKeysEnabled
    ? describeFailure("media-keys-disabled", kind)
    : !info.accessibility
      ? describeFailure("no-accessibility", kind)
      : null;

  if (blocker) {
    return <GuidanceDetail guidance={blocker} onReload={reload} />;
  }

  const level = value ?? 0;
  const step = formatStep(view.adjustment.amount);
  const detailLines = [
    '<div align="center">',
    "",
    `# ${title}`,
    "",
    `## ${formatPercent(level)}`,
    "",
    `### ${sliderBar(level)}`,
    "",
    needsReload
      ? "Last confirmed level. Press **⌘ R** to reload before adjusting."
      : "Use **←** and **→** to adjust the level.",
  ];
  if (value === null) {
    detailLines.push("", "_The current level is not available yet. Adjust the slider once to sync it._");
  }
  detailLines.push(
    "",
    info.displayName ? `Display: **${displayLabel(info.displayName)}** · Step: **${step}**` : `Step: **${step}**`,
    "",
    "</div>",
  );

  return (
    <Detail
      markdown={detailLines.join("\n")}
      actions={
        <ActionPanel>
          <Action title="Done" onAction={() => closeMainWindow()} />
          <Action
            title={`Decrease ${title}`}
            shortcut={{ modifiers: [], key: "arrowLeft" }}
            onAction={() => nudge(-1)}
          />
          <Action
            title={`Increase ${title}`}
            shortcut={{ modifiers: [], key: "arrowRight" }}
            onAction={() => nudge(1)}
          />
          <Action title="Reload" shortcut={Keyboard.Shortcut.Common.Refresh} onAction={reload} />
          <Action title="Open Extension Preferences" onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}
