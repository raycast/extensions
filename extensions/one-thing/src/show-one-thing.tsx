import {
  MenuBarExtra,
  Cache,
  Icon,
  updateCommandMetadata,
  launchCommand,
  LaunchType,
  environment,
  getPreferenceValues,
  showToast,
  Toast,
} from "@raycast/api";
import { useEffect, useState } from "react";
import {
  CLOSED_MESSAGE,
  History,
  Outcome,
  answer,
  atFloor,
  correctionDay,
  reopen,
  setThing,
  showedUp,
  smaller,
} from "./check-in";
import { loadHistory, todayKey, updateHistory } from "./check-in-storage";

const cache = new Cache();

export default function Command() {
  const { dailyCheckIn } = getPreferenceValues<Preferences.ShowOneThing>();
  return dailyCheckIn ? <CheckInMenu /> : <PlainMenu />;
}

// Daily check-in off (the default): the menu bar works exactly as before.
function PlainMenu() {
  const oneThing = cache.get("onething");

  if (!oneThing) {
    updateCommandMetadata({ subtitle: null });
    return null;
  }

  updateCommandMetadata({ subtitle: oneThing });

  return (
    <MenuBarExtra title={oneThing}>
      <MenuItem />
    </MenuBarExtra>
  );
}

function MenuItem() {
  if (environment.launchType === LaunchType.UserInitiated) {
    changeTheThing();
  }

  return null;
}

const EVENING_FROM = 18;

const OUTCOME_ICON: Record<Outcome, Icon> = {
  done: Icon.CheckCircle,
  some: Icon.CircleProgress50,
  not: Icon.Moon,
};

// launchCommand throws if Set One Thing is disabled, so the failure is shown instead of lost.
async function changeTheThing() {
  try {
    await launchCommand({ name: "set-one-thing", type: LaunchType.UserInitiated });
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open Set One Thing",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

// Daily check-in on: the menu bar opens a menu to answer how today went.
function CheckInMenu() {
  const { eveningNudge } = getPreferenceValues<Preferences.ShowOneThing>();
  const [history, setHistory] = useState<History | null>(null);
  const oneThing = cache.get("onething");

  useEffect(() => {
    loadHistory().then(setHistory, () => setHistory({ days: {} }));
  }, []);

  if (!oneThing) {
    updateCommandMetadata({ subtitle: null });
    return null;
  }

  updateCommandMetadata({ subtitle: oneThing });

  if (!history) return <MenuBarExtra isLoading title={oneThing} />;

  async function run(change: (h: History, today: string) => History) {
    setHistory(await updateHistory(change));
  }

  async function makeSmaller() {
    const next = smaller(cache.get("onething") ?? oneThing ?? "");
    cache.set("onething", next);
    await run((h, t) => setThing(h, t, next));
  }

  const today = todayKey();
  const day = history.days[today];
  const count = <MenuBarExtra.Item title={`Days you showed up: ${showedUp(history)}`} />;
  const change = <MenuBarExtra.Item title="Change the Thing…" icon={Icon.Pencil} onAction={changeTheThing} />;

  // A recent day that closed unanswered can be corrected whether or not today is answered.
  const fixDay = correctionDay(history, today);
  const correction = fixDay ? (
    <MenuBarExtra.Section title={`Unanswered on ${fixDay}: ${history.days[fixDay].thing}`}>
      <MenuBarExtra.Item title="Done" icon={Icon.CheckCircle} onAction={() => run((h) => answer(h, fixDay, "done"))} />
      <MenuBarExtra.Item
        title="Did Some of It"
        icon={Icon.CircleProgress50}
        onAction={() => run((h) => answer(h, fixDay, "some"))}
      />
    </MenuBarExtra.Section>
  ) : null;

  if (day?.outcome) {
    const outcome = day.outcome;
    return (
      <MenuBarExtra title={oneThing} icon={OUTCOME_ICON[outcome]} tooltip={CLOSED_MESSAGE[outcome]}>
        <MenuBarExtra.Item title={CLOSED_MESSAGE[outcome]} />
        {count}
        <MenuBarExtra.Section>
          <MenuBarExtra.Item
            title="Change Today's Answer"
            icon={Icon.ArrowCounterClockwise}
            onAction={() => run((h, t) => reopen(h, t))}
          />
          {change}
        </MenuBarExtra.Section>
        {correction}
      </MenuBarExtra>
    );
  }

  // After 6 p.m. an unanswered day gets a different icon shape and tooltip. No sound, no notification.
  const nudge = eveningNudge && new Date().getHours() >= EVENING_FROM;

  return (
    <MenuBarExtra
      title={oneThing}
      icon={nudge ? Icon.CircleEllipsis : Icon.Circle}
      tooltip={nudge ? `${oneThing}\nStill open. Answer when you can.` : oneThing}
    >
      <MenuBarExtra.Section title="How did it go today?">
        <MenuBarExtra.Item title="Done" icon={Icon.CheckCircle} onAction={() => run((h, t) => answer(h, t, "done"))} />
        <MenuBarExtra.Item
          title="Did Some of It"
          icon={Icon.CircleProgress50}
          onAction={() => run((h, t) => answer(h, t, "some"))}
        />
        <MenuBarExtra.Item title="Not Today" icon={Icon.Moon} onAction={() => run((h, t) => answer(h, t, "not"))} />
      </MenuBarExtra.Section>
      {correction}
      <MenuBarExtra.Section>
        {!atFloor(oneThing) ? (
          <MenuBarExtra.Item
            title="Make It Smaller"
            subtitle={smaller(oneThing)}
            icon={Icon.ArrowDown}
            onAction={makeSmaller}
          />
        ) : null}
        {change}
        {count}
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
