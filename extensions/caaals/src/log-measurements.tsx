import { Action, ActionPanel, Form, Icon } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { deleteMeasurement, getMeasurements, getProfile, saveMeasurements } from "./api";
import { Saved, SavedChange } from "./components/Saved";
import { gone, inSteps, withReceipt } from "./receipts";
import type { BodyMeasurement, MeasurementSite, UnitSystem } from "./types";
import { formatDayInSentence, formatLength, lengthToCm, parseNumber } from "./utils";

const SITES: { site: MeasurementSite; title: string; maxCm: number }[] = [
  { site: "waistCm", title: "Waist", maxCm: 300 },
  { site: "hipsCm", title: "Hips", maxCm: 300 },
  { site: "chestCm", title: "Chest", maxCm: 300 },
  { site: "armCm", title: "Arm", maxCm: 100 },
  { site: "thighCm", title: "Thigh", maxCm: 150 },
];
const MIN_CM = 10;

type Values = Partial<Record<MeasurementSite, number>>;

/** Tape measurements for today. Fill in the ones you took: the rest are left as they are. */
export default function LogMeasurements() {
  const [errors, setErrors] = useState<Partial<Record<MeasurementSite, string>>>({});
  const [saved, setSaved] = useState<SavedChange | null>(null);

  const { data, isLoading, revalidate } = useCachedPromise(async () => {
    const [profile, measurements] = await Promise.all([
      getProfile(),
      // For the form's own lines. What a save changes is read again when it is saved.
      getMeasurements().catch((): BodyMeasurement[] | null => null),
    ]);
    return { profile, measurements };
  });

  if (saved) {
    return (
      <Saved
        change={saved}
        onUndone={() => {
          setSaved(null);
          revalidate();
        }}
      />
    );
  }

  const units: UnitSystem = data?.profile.unitSystem ?? "metric";
  const unit = units === "imperial" ? "in" : "cm";
  const last = data?.measurements?.[0] ?? null;

  async function handleSubmit(form: Record<MeasurementSite, string>) {
    const values: Values = {};
    const problems: Partial<Record<MeasurementSite, string>> = {};
    for (const { site, maxCm } of SITES) {
      const text = form[site]?.trim() ?? "";
      if (text === "") continue;
      const cm = lengthToCm(parseNumber(text), units);
      if (Number.isNaN(cm) || cm < MIN_CM || cm > maxCm) {
        problems[site] = `Enter a number between ${formatLength(MIN_CM, units)} and ${formatLength(maxCm, units)}`;
        continue;
      }
      values[site] = cm;
    }
    if (Object.keys(problems).length > 0) {
      setErrors(problems);
      return;
    }
    const entered = Object.keys(values) as MeasurementSite[];
    if (entered.length === 0) {
      setErrors({ waistCm: "Add at least one measurement" });
      return;
    }

    await withReceipt("Saving", "Couldn't save that", async () => {
      // Read now, not when the form opened: measurements taken on the phone
      // since then are what this save adds to, and what Undo must leave alone.
      const measurements = await getMeasurements().catch((): BodyMeasurement[] | null => null);
      const { row: written, created } = await saveMeasurements(values);
      // The API says whether the day already had a row, so "nothing was
      // measured that day" is never a guess from a list.
      const earlier = created ? null : (measurements?.find((row) => row.loggedDate === written.loggedDate) ?? null);

      const title =
        entered.length === 1
          ? `Saved ${SITES.find((s) => s.site === entered[0])!.title.toLowerCase()}`
          : "Saved your measurements";
      const line = entered
        .map(
          (site) =>
            `${SITES.find((s) => s.site === site)!.title} ${formatLength(written[site] ?? values[site]!, units)}`,
        )
        .join(" · ");

      const undo = undoFor(written, created, earlier, entered);
      const change: SavedChange = {
        title,
        line,
        undo,
        undone: created ? "Measurements removed" : "Back to what it was",
      };
      setSaved(change);
      return {
        title,
        message: line,
        undo,
        undone: change.undone,
        after: () => {
          setSaved(null);
          revalidate();
        },
      };
    });
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Measurements" icon={Icon.Ruler} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description
        text={
          last
            ? `Last measured ${formatDayInSentence(last.loggedDate)}. Fill in the ones you took today.`
            : "Fill in the ones you took today."
        }
      />
      {SITES.map(({ site, title }, index) => (
        <Form.TextField
          key={site}
          id={site}
          title={`${title} (${unit})`}
          placeholder="–"
          info={last?.[site] != null ? `Last time ${formatLength(last[site]!, units)}` : undefined}
          error={errors[site]}
          onChange={() => {
            if (errors[site]) setErrors((current) => ({ ...current, [site]: undefined }));
          }}
          autoFocus={index === 0}
        />
      ))}
    </Form>
  );
}

/**
 * How to take a save back, when it can be put back exactly.
 * Nothing measured that day before (the API says so): remove the day's row.
 * Every site entered already had a value that day: write those values back, on
 * that same day. A site that was empty before cannot be emptied again, and a
 * row that was there but could not be read first is not known: no Undo is
 * offered for either, because removing the day would take the earlier
 * measurements with it.
 */
function undoFor(
  written: BodyMeasurement,
  created: boolean,
  earlier: BodyMeasurement | null,
  entered: MeasurementSite[],
): (() => Promise<void>) | undefined {
  if (created) return inSteps([() => gone(deleteMeasurement(written.id))]);
  if (!earlier) return undefined;
  const before: Values = {};
  for (const site of entered) {
    const value = earlier[site];
    if (value == null) return undefined;
    before[site] = value;
  }
  return inSteps([() => saveMeasurements(before, written.loggedDate)]);
}
