import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { deleteWeight, getProfile, getWeightEntries, getWeightStats, logWeight } from "./api";
import { Saved, SavedChange } from "./components/Saved";
import { gone, inSteps, withReceipt } from "./receipts";
import type { WeightEntry } from "./types";
import { formatDayInSentence, formatWeight, formatWeightChange, lbToKg, parseNumber } from "./utils";

export default function LogWeight() {
  const [weightError, setWeightError] = useState<string | undefined>();
  const [bodyFatError, setBodyFatError] = useState<string | undefined>();
  const { push, pop } = useNavigation();
  // Whether the saved screen is still on top of this form. Undo takes it off
  // once, whichever Undo is pressed (the screen's or the receipt's).
  const savedOpen = useRef(false);

  const { data, isLoading, revalidate } = useCachedPromise(async () => {
    const [profile, stats, weighIns] = await Promise.all([
      getProfile(),
      getWeightStats(),
      // For the form's own lines. What a save replaces is read again when it is saved.
      getWeightEntries().catch((): WeightEntry[] | null => null),
    ]);
    return { profile, stats, weighIns };
  });

  const afterUndo = () => {
    if (savedOpen.current) {
      savedOpen.current = false;
      pop();
    }
    revalidate();
  };

  const units = data?.profile.unitSystem ?? "metric";
  const unit = units === "imperial" ? "lb" : "kg";
  const stats = data?.stats;
  const last = data?.weighIns?.[0] ?? null;

  const facts = [
    ...(last ? [`Last weigh-in ${formatWeight(last.weightKg, units)}, ${formatDayInSentence(last.loggedDate)}`] : []),
    ...(stats?.change7d != null ? [`${formatWeightChange(stats.change7d, units)} in 7 days`] : []),
    ...(stats?.goal != null ? [`Goal ${formatWeight(stats.goal, units)}`] : []),
  ];

  async function handleSubmit(values: { weight: string; bodyFat: string; note: string }) {
    const typed = parseNumber(values.weight);
    if (Number.isNaN(typed)) {
      setWeightError("Enter your weight as a number");
      return;
    }
    const weightKg = units === "imperial" ? lbToKg(typed) : Math.round(typed * 10) / 10;
    if (weightKg < 20 || weightKg > 500) {
      setWeightError(
        units === "imperial" ? "Enter a weight between 44 and 1,100 lb" : "Enter a weight between 20 and 500 kg",
      );
      return;
    }

    let bodyFatPct: number | undefined;
    if (values.bodyFat.trim() !== "") {
      bodyFatPct = parseNumber(values.bodyFat);
      if (Number.isNaN(bodyFatPct) || bodyFatPct < 3 || bodyFatPct > 70) {
        setBodyFatError("Enter a number between 3 and 70");
        return;
      }
    }

    await withReceipt("Logging", "Couldn't log that", async () => {
      // Read now, not when the form opened: a weigh-in from the phone since then
      // is what this one replaces, and what Undo has to put back.
      const weighIns = await getWeightEntries().catch((): WeightEntry[] | null => null);
      const { entry: written, created } = await logWeight({
        weightKg,
        bodyFatPct,
        note: values.note.trim() || undefined,
      });
      // A day holds one weigh-in. The API says whether this one took another's
      // place, so "nothing was there" is never a guess from a list.
      const replaced = created ? null : (weighIns?.find((entry) => entry.loggedDate === written.loggedDate) ?? null);
      const before = (weighIns ?? data?.weighIns)?.find((entry) => entry.loggedDate !== written.loggedDate) ?? null;

      const title = `Logged ${formatWeight(written.weightKg, units)}`;
      const line = replaced
        ? `It replaces ${formatWeight(replaced.weightKg, units)} from earlier that day.`
        : !created
          ? "It replaces your earlier weigh-in that day."
          : before
            ? `${sentence(formatWeightChange(written.weightKg - before.weightKg, units))} from last time.`
            : undefined;

      const undo = undoFor(written, created, replaced);
      const change: SavedChange = {
        title,
        line,
        undo,
        undone: created ? "Weigh-in removed" : "Back to your earlier weigh-in",
      };
      savedOpen.current = true;
      push(<Saved change={change} onUndone={afterUndo} />, () => {
        savedOpen.current = false;
        revalidate();
      });
      return { title, message: line, undo, undone: change.undone, after: afterUndo };
    });
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Log Weight" icon={Icon.LineChart} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      {facts.length > 0 && <Form.Description text={facts.join("  ·  ")} />}
      <Form.TextField
        id="weight"
        title={`Weight (${unit})`}
        placeholder="–"
        error={weightError}
        onChange={() => {
          if (weightError) setWeightError(undefined);
        }}
        autoFocus
      />
      <Form.TextField
        id="bodyFat"
        title="Body Fat (%)"
        placeholder="–"
        info="Optional."
        error={bodyFatError}
        onChange={() => {
          if (bodyFatError) setBodyFatError(undefined);
        }}
      />
      <Form.TextField id="note" title="Note" info="Optional." />
    </Form>
  );
}

/**
 * How to take a weigh-in back, when it can be put back exactly.
 * Nothing that day before (the API says so): remove it. A weigh-in typed in
 * earlier that day: remove this one, then write the earlier one back at its own
 * time, as two steps, so trying again after the second one failed does not
 * start by removing what is already gone. One that came from Apple Health
 * cannot be written back as it was, and one that was replaced but could not be
 * read first is not known: no Undo is offered for either. And a weigh-in that
 * was changed after this one was saved (on the phone, say) is not this one any
 * more: Undo leaves it alone.
 */
function undoFor(
  written: WeightEntry,
  created: boolean,
  replaced: WeightEntry | null,
): (() => Promise<void>) | undefined {
  const remove = async () => {
    const now = (await getWeightEntries()).find((entry) => entry.id === written.id);
    if (!now) return;
    // A day keeps one row, so a later weigh-in lands on this id. Its time tells
    // it apart even when the numbers are the same.
    if (
      Date.parse(now.loggedAt) !== Date.parse(written.loggedAt) ||
      now.weightKg !== written.weightKg ||
      (now.bodyFatPct ?? null) !== (written.bodyFatPct ?? null) ||
      (now.note ?? null) !== (written.note ?? null)
    ) {
      throw new Error("That weigh-in has changed since. It's left as it is.");
    }
    await gone(deleteWeight(written.id));
  };
  if (created) return inSteps([remove]);
  if (!replaced) return undefined;
  if (replaced.source && replaced.source !== "manual") return undefined;
  return inSteps([
    remove,
    () =>
      logWeight({
        weightKg: replaced.weightKg,
        bodyFatPct: replaced.bodyFatPct,
        note: replaced.note,
        loggedAt: replaced.loggedAt,
      }),
  ]);
}

function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
