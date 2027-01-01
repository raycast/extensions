import { Action, ActionPanel, Color, Icon, Keyboard, List, popToRoot, showToast, Toast } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { ReactNode, useEffect, useRef, useState } from "react";
import {
  addFavorite,
  analyzeImage,
  ApiError,
  analyzeText,
  getDay,
  logAnalysedMeal,
  loggedAtOn,
  saveMealFromEntries,
} from "../api";
import { once, undoWritten, withReceipt } from "../receipts";
import type { AnalysisItem, AnalysisResponse, BatchResult, DiaryEntry, MealType, NutritionSource } from "../types";
import {
  confidenceMeta,
  errorMessage,
  formatDay,
  formatMealType,
  formatServingWithQuantity,
  getDefaultServing,
  kcal,
  mealIcon,
  MEALS,
  plural,
  remainingLine,
  scaleNutrition,
  today,
} from "../utils";

const QUANTITIES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4];

const SOURCE_LABELS: Record<NutritionSource, string> = {
  database: "Nutrition database",
  ai_estimated: "AI estimate",
  label_extracted: "Label",
};

/**
 * The server refused a write before doing any of it (a 4xx: not valid, too
 * many requests, not signed in). Anything else, no answer at all or a 5xx on
 * the way back, says nothing about whether the write happened.
 */
function wasRefused(err: unknown): boolean {
  return err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 408;
}

function fail(toast: Toast, title: string, message: string) {
  toast.style = Toast.Style.Failure;
  toast.title = title;
  toast.message = message;
}

/** What is analysed: the user's words, or a photo with an optional note. */
export type MealSource =
  | { kind: "text"; description: string }
  | { kind: "image"; base64: string; mimeType: "image/jpeg" | "image/png" | "image/webp"; caption?: string };

interface Edit {
  quantity?: number;
  servingId?: string;
  out?: boolean;
}

/** Foods that are in the diary, with the one Undo that takes exactly those back out. */
interface Written {
  entries: DiaryEntry[];
  undo: () => Promise<void>;
}

/**
 * The review after an AI analysis: one row per food the analysis found, as the
 * apps log them. Amounts and the meal are changed here, a food can be left
 * out, and one action logs the lot as one meal. It stays on screen afterwards
 * as the receipt, so the log can be undone.
 */
export function MealReview({
  source,
  meal: initialMeal,
  date,
  form,
}: {
  source: MealSource;
  meal: MealType;
  /** The diary day (YYYY-MM-DD), when one was chosen. Absent means now. */
  date?: string;
  /**
   * The form this came from, to describe the meal another way. It opens on the
   * meal as it stands here, and on the same day and photo. `blank` asks for an
   * empty one, to log something else.
   */
  form?: (start: { meal: MealType; blank?: boolean }) => ReactNode;
}) {
  const day = date ?? today();
  const [analysis, setAnalysis] = useState<AnalysisResponse | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [isLoading, setIsLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  const [meal, setMeal] = useState<MealType>(initialMeal);
  const [edits, setEdits] = useState<Record<number, Edit>>({});
  // One write at a time on this screen, a log or an Undo. The ref is the guard
  // (two actions fired before the next draw both read the old state), the
  // state is what the screen shows.
  const busy = useRef(false);
  const [isBusy, setIsBusy] = useState(false);
  const [logged, setLogged] = useState<Written | null>(null);
  // Foods a log wrote before another food in it failed, by row. They are in the
  // diary as they were sent, so they can no longer be changed here.
  const [part, setPart] = useState<(Written & { rows: Set<number> }) | null>(null);
  // A log was sent and no answer came back: it may be in the diary or not.
  // Until the server says which, the only thing to do is send the SAME log
  // again (same keys, same foods, same time), which cannot save it twice.
  const [unsure, setUnsure] = useState(false);
  const [leftLine, setLeftLine] = useState<string | null>(null);
  // The log went in but its extra (Favorites, a saved meal) did not: said in
  // the receipt, and offered again on the logged screen.
  const [missedExtra, setMissedExtra] = useState<"favorite" | "meal" | null>(null);
  // Each food keeps one key across retries of the same log, so a retry after a
  // lost answer never logs it twice. A new key after an Undo or a new analysis:
  // that is a new log.
  const keyBase = useRef(randomUUID());
  // The time a log was first sent at. Its retries keep it, so the foods of one
  // meal never land on two sides of midnight.
  const sentAt = useRef<string | null>(null);
  // What else a log was asked to do (add to Favorites, save as a meal). It
  // belongs to the log like its keys and its time: "Try Logging Again" and
  // "Log the Rest" finish the log that was asked for, not a plainer one.
  const extraAsked = useRef<"favorite" | "meal" | undefined>(undefined);
  const newLog = () => {
    keyBase.current = randomUUID();
    sentAt.current = null;
    extraAsked.current = undefined;
  };
  // What is analysed is fixed when the screen opens: a parent that draws again
  // must not start (and bill) a second analysis.
  const analysed = useRef(source).current;

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(undefined);
    const run =
      analysed.kind === "text"
        ? analyzeText(analysed.description)
        : analyzeImage(analysed.base64, analysed.mimeType, analysed.caption);
    run
      .then((response) => {
        if (cancelled) return;
        // Amounts and "left out" belong to the foods of the analysis they were
        // made on. A new one may find other foods, or the same in another order.
        setEdits({});
        newLog();
        setAnalysis(response);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [analysed, attempt]);

  const what = source.kind === "text" ? source.description : (source.caption ?? "Your photo");
  const retry = (
    <Action
      title="Try Again"
      icon={Icon.ArrowClockwise}
      onAction={() => {
        // Not while a log is on its way: a new analysis would make it a new log.
        if (!busy.current) setAttempt((a) => a + 1);
      }}
    />
  );
  const edit = form ? (
    <Action.Push
      title={source.kind === "text" ? "Edit Description" : "Add a Note"}
      icon={Icon.Pencil}
      shortcut={Keyboard.Shortcut.Common.Edit}
      target={form({ meal })}
    />
  ) : null;

  if (error) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't analyze that"
          description={error}
          actions={
            <ActionPanel>
              {retry}
              {edit}
            </ActionPanel>
          }
        />
      </List>
    );
  }

  if (isLoading || !analysis) {
    return (
      <List isLoading>
        <List.EmptyView icon={Icon.Wand} title="Analyzing" description={what} />
      </List>
    );
  }

  const { result, tokenBalance } = analysis;
  const rows = result.items
    .map((item, index) => {
      const serving = item.food.servings.find((s) => s.id === edits[index]?.servingId) ?? getDefaultServing(item.food);
      const quantity = edits[index]?.quantity ?? item.quantity ?? 1;
      return {
        item,
        index,
        serving,
        quantity,
        out: edits[index]?.out === true,
        scaled: scaleNutrition(item.food.nutrition, serving, quantity),
      };
    })
    .filter((row) => row.item.identified !== false);

  if (rows.length === 0) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.QuestionMarkCircle}
          title="Couldn't find a food in that"
          description={
            source.kind === "text"
              ? "Try describing it another way."
              : "Try another photo, or add a note saying what it is."
          }
          actions={
            <ActionPanel>
              {edit}
              {retry}
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const included = rows.filter((row) => !row.out);
  const total = included.reduce((sum, row) => sum + row.scaled.calories, 0);
  // Nothing about the meal changes while a log of it is on its way: the screen
  // would then show amounts or a meal that are not the ones being saved.
  const setEdit = (index: number, change: Edit) => {
    if (busy.current) return;
    setEdits((current) => ({ ...current, [index]: { ...current[index], ...change } }));
  };
  const changeMeal = (to: MealType) => {
    if (!busy.current) setMeal(to);
  };

  /** Take a log back, then let the same foods be logged again as a new log. */
  function undoOf(entries: DiaryEntry[]): () => Promise<void> {
    const remove = undoWritten(entries);
    // The receipt's Undo and the list's Undo are the same act: whichever comes
    // second gets the first one's outcome.
    return once(async () => {
      // An Undo that ran beside a log would take back only what it knew of and
      // then forget the rest, which the next log would save a second time.
      if (busy.current) throw new Error("This meal is still being saved. Try again in a moment.");
      busy.current = true;
      setIsBusy(true);
      try {
        await remove();
        newLog();
        setPart(null);
        setLogged(null);
        setLeftLine(null);
        setMissedExtra(null);
      } finally {
        busy.current = false;
        setIsBusy(false);
      }
    });
  }

  async function log(also?: "favorite" | "meal") {
    if (included.length === 0 || busy.current) return;
    busy.current = true;
    setIsBusy(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Logging" });
    const key = keyBase.current;
    let entries: DiaryEntry[];
    let undo: () => Promise<void>;
    let extra = "";
    let missed: "favorite" | "meal" | null = null;
    try {
      let batch: BatchResult;
      try {
        // A chosen day is filed by the account's clock, not this Mac's. If
        // that clock can't be read this stops here, before anything is written.
        sentAt.current ??= await loggedAtOn(meal, date);
      } catch (err) {
        fail(toast, "Couldn't log that", errorMessage(err));
        return;
      }
      const extraWanted = also ?? extraAsked.current;
      extraAsked.current = extraWanted;
      try {
        batch = await logAnalysedMeal({
          meal,
          loggedAt: sentAt.current,
          analysisId: result.analysisId,
          items: included.map((row) => ({
            item: row.item,
            servingId: row.serving.id,
            quantity: row.quantity,
            clientKey: `${key}#${row.index}`,
          })),
        });
      } catch (err) {
        if (wasRefused(err)) {
          // The server said no before writing anything. If nothing of this log
          // is in the diary or in doubt, the next try is a log of its own.
          if (!part && !unsure) {
            sentAt.current = null;
            extraAsked.current = undefined;
          }
          fail(toast, "Couldn't log that", errorMessage(err));
        } else {
          // No answer, or one that says nothing about the write: it may have
          // been saved. From here only the same log can be sent again.
          setUnsure(true);
          fail(toast, "Couldn't confirm that log", "It may have been saved. Try again so it's logged once.");
        }
        return;
      }
      // The server answered for every food, so nothing is in doubt any more.
      setUnsure(false);
      const written = new Map<number, DiaryEntry>();
      for (const answer of batch.items) {
        const row = included[answer.index];
        if (row && answer.entry) written.set(row.index, answer.entry);
      }
      entries = [...written.values()];
      if (entries.length < included.length) {
        // Sending the log again is safe: what already landed is not logged
        // twice. It is not changed either, so those rows are locked from here.
        setPart({ entries, undo: undoOf(entries), rows: new Set(written.keys()) });
        fail(toast, `Logged ${entries.length} of ${plural(included.length, "food")}`, "Log the rest to finish.");
        return;
      }

      if (extraWanted === "favorite") {
        const saved = await addFavorite(included[0]!.item.food).then(
          () => true,
          () => false,
        );
        if (saved) extra = " · added to Favorites";
        else missed = "favorite";
      } else if (extraWanted === "meal") {
        const saved = await saveMealFromEntries(entries.map((entry) => entry.id)).then(
          () => true,
          () => false,
        );
        if (saved) extra = " · saved as a meal";
        else missed = "meal";
      }

      undo = undoOf(entries);
      setPart(null);
      setMissedExtra(missed);
      setLogged({ entries, undo });
    } finally {
      busy.current = false;
      setIsBusy(false);
    }

    // The log is done. What follows only reads, so Undo is free to run.
    // The day it was filed under is the server's to say.
    const left = await getDay(entries[0]?.loggedDate ?? day, { quiet: true })
      .then(remainingLine)
      .catch(() => null);
    // Undone while that was read: there is no receipt to show any more.
    if (keyBase.current !== key) return;
    setLeftLine(left);
    const name = included.length === 1 ? included[0]!.item.food.name : plural(included.length, "food");
    await withReceipt(
      "Logging",
      "Couldn't log that",
      async () => ({
        title: `Logged ${name}`,
        // The food is logged either way. An extra that failed is said, not dropped.
        message: `${kcal(total)} to ${formatMealType(meal).toLowerCase()}${extra}${
          missed === "favorite"
            ? ". Couldn't add it to Favorites."
            : missed === "meal"
              ? ". Couldn't save it as a meal."
              : ""
        }`,
        undo,
        undone: "Removed from your diary",
      }),
      toast,
    );
  }

  /**
   * The extra a log asked for and did not get, tried again on its own. It is a
   * write like the others on this screen, so it takes the same lock: pressed
   * twice, it would save the meal twice.
   */
  async function saveExtra(which: "favorite" | "meal", entries: DiaryEntry[]) {
    if (busy.current) return;
    busy.current = true;
    setIsBusy(true);
    try {
      await withReceipt("Saving", "Couldn't save that", async () => {
        if (which === "favorite") await addFavorite(included[0]!.item.food);
        else await saveMealFromEntries(entries.map((entry) => entry.id));
        setMissedExtra(null);
        return { title: which === "favorite" ? "Added to Favorites" : "Saved as a meal" };
      });
    } finally {
      busy.current = false;
      setIsBusy(false);
    }
  }

  const isLogged = logged !== null;
  const title = `${isLogged ? "Logged to " : ""}${formatMealType(meal)} · ${formatDay(day)}`;
  const subtitle = isLogged
    ? [kcal(total), leftLine].filter(Boolean).join(" · ")
    : unsure
      ? "Not confirmed yet"
      : part
        ? `${part.entries.length} of ${plural(included.length, "food")} logged`
        : `${plural(included.length, "food")} · ${kcal(total)}`;
  // While a log is in doubt, or part of it is in, the diary may hold these
  // foods as they were sent: nothing about them is changed from here.
  const logTitle = unsure
    ? "Try Logging Again"
    : part
      ? "Log the Rest"
      : included.length === 1
        ? `Log to ${formatMealType(meal)}`
        : `Log ${included.length} Foods to ${formatMealType(meal)}`;

  return (
    <List isLoading={isBusy} isShowingDetail searchBarPlaceholder="Filter the foods found">
      <List.Section title={title} subtitle={subtitle}>
        {rows
          .filter((row) => !isLogged || !row.out)
          .map((row) => ({ row, isIn: part?.rows.has(row.index) === true }))
          .map(({ row, isIn }) => (
            <List.Item
              key={row.index}
              title={row.item.food.name}
              icon={
                isLogged || isIn
                  ? { source: Icon.CheckCircle, tintColor: Color.Green }
                  : row.out
                    ? { source: Icon.Circle, tintColor: Color.SecondaryText }
                    : mealIcon(meal)
              }
              accessories={[
                ...(row.out ? [{ tag: { value: "Left out", color: Color.SecondaryText } }] : []),
                ...(isIn && !isLogged ? [{ tag: { value: "Logged", color: Color.Green } }] : []),
                ...(row.item.requiresConfirmation && !isLogged && !isIn
                  ? [{ icon: { source: Icon.Warning, tintColor: Color.Yellow }, tooltip: "Check this one" }]
                  : []),
                { text: kcal(row.scaled.calories) },
              ]}
              detail={
                <ItemDetail
                  row={row}
                  tokenBalance={tokenBalance}
                  source={row.item.nutritionSource ?? result.nutritionSource}
                />
              }
              actions={
                isLogged ? (
                  <ActionPanel>
                    <Action title="Done" icon={Icon.Checkmark} onAction={() => popToRoot()} />
                    <Action
                      title="Undo"
                      icon={Icon.Undo}
                      shortcut={{ modifiers: ["cmd"], key: "z" }}
                      onAction={() =>
                        withReceipt("Undoing", "Couldn't undo that", async () => {
                          await logged.undo();
                          return { title: "Removed from your diary" };
                        })
                      }
                    />
                    {missedExtra && (
                      <Action
                        title={missedExtra === "favorite" ? "Add to Favorites" : "Save as a Meal"}
                        icon={missedExtra === "favorite" ? Icon.Star : Icon.Bookmark}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                        onAction={() => saveExtra(missedExtra, logged.entries)}
                      />
                    )}
                    {form ? (
                      <Action.Push title="Log Something Else" icon={Icon.Plus} target={form({ meal, blank: true })} />
                    ) : null}
                  </ActionPanel>
                ) : isBusy ? (
                  // A log is on its way: nothing is changed or sent beside it.
                  <ActionPanel />
                ) : unsure ? (
                  // In doubt: the same log again is the one safe thing to do.
                  <ActionPanel>
                    <Action title={logTitle} icon={Icon.ArrowClockwise} onAction={() => log()} />
                  </ActionPanel>
                ) : (
                  <ActionPanel>
                    <Action title={logTitle} icon={Icon.Checkmark} onAction={() => log()} />
                    {included.length === 1 ? (
                      <Action
                        title="Log and Add to Favorites"
                        icon={Icon.Star}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                        onAction={() => log("favorite")}
                      />
                    ) : (
                      <Action
                        title="Log and Save as a Meal"
                        icon={Icon.Bookmark}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                        onAction={() => log("meal")}
                      />
                    )}
                    {part && (
                      <Action
                        title="Remove What Was Logged"
                        icon={Icon.Undo}
                        shortcut={{ modifiers: ["cmd"], key: "z" }}
                        onAction={() =>
                          withReceipt("Removing", "Couldn't remove that", async () => {
                            await part.undo();
                            return { title: "Removed from your diary" };
                          })
                        }
                      />
                    )}
                    {/* A food that is already in the diary is not changed from here: the log would not carry it. */}
                    {!isIn && (
                      <ActionPanel.Section title={row.item.food.name}>
                        <ActionPanel.Submenu
                          title="Change Amount"
                          icon={Icon.Hashtag}
                          shortcut={{ modifiers: ["cmd"], key: "u" }}
                        >
                          {QUANTITIES.map((q) => (
                            <Action
                              key={q}
                              title={formatServingWithQuantity(row.serving, q)}
                              icon={q === row.quantity ? Icon.Checkmark : undefined}
                              onAction={() => setEdit(row.index, { quantity: q })}
                            />
                          ))}
                        </ActionPanel.Submenu>
                        {row.item.food.servings.length > 1 && (
                          <ActionPanel.Submenu
                            title="Change Serving"
                            icon={Icon.Ruler}
                            shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
                          >
                            {row.item.food.servings.map((s) => (
                              <Action
                                key={s.id}
                                title={s.description}
                                icon={s.id === row.serving.id ? Icon.Checkmark : undefined}
                                onAction={() => setEdit(row.index, { servingId: s.id })}
                              />
                            ))}
                          </ActionPanel.Submenu>
                        )}
                        {rows.length > 1 && (
                          <Action
                            title={row.out ? "Put Back" : "Leave out"}
                            icon={row.out ? Icon.PlusCircle : Icon.MinusCircle}
                            shortcut={Keyboard.Shortcut.Common.Remove}
                            onAction={() => setEdit(row.index, { out: !row.out })}
                          />
                        )}
                      </ActionPanel.Section>
                    )}
                    {/* With part of the meal in the diary, its meal and its foods are settled. */}
                    {!part && (
                      <ActionPanel.Section>
                        <ActionPanel.Submenu
                          title="Change Meal"
                          icon={Icon.Calendar}
                          shortcut={{ modifiers: ["cmd"], key: "m" }}
                        >
                          {MEALS.map((m) => (
                            <Action
                              key={m}
                              title={formatMealType(m)}
                              icon={mealIcon(m)}
                              onAction={() => changeMeal(m)}
                            />
                          ))}
                        </ActionPanel.Submenu>
                        {edit}
                        {retry}
                      </ActionPanel.Section>
                    )}
                  </ActionPanel>
                )
              }
            />
          ))}
      </List.Section>
    </List>
  );
}

function ItemDetail({
  row,
  tokenBalance,
  source,
}: {
  row: {
    item: AnalysisItem;
    serving: ReturnType<typeof getDefaultServing>;
    quantity: number;
    scaled: ReturnType<typeof scaleNutrition>;
  };
  tokenBalance: AnalysisResponse["tokenBalance"];
  source?: NutritionSource;
}) {
  const { item, serving, quantity, scaled } = row;
  const confidence = confidenceMeta(item.confidence);
  const notes = [
    ...(item.requiresConfirmation
      ? ["Check this one. The calories are unusually high, or the estimate is unsure."]
      : []),
    ...(item.warnings ?? []),
  ];
  const markdown = [
    `### ${item.food.name}${item.food.brand ? ` (${item.food.brand})` : ""}`,
    ...notes.map((note) => `> ${note}`),
  ].join("\n\n");

  return (
    <List.Item.Detail
      markdown={markdown}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Calories" text={kcal(scaled.calories)} />
          <List.Item.Detail.Metadata.Label title="Protein" text={`${scaled.protein} g`} />
          <List.Item.Detail.Metadata.Label title="Carbs" text={`${scaled.carbs} g`} />
          <List.Item.Detail.Metadata.Label title="Fat" text={`${scaled.fat} g`} />
          {scaled.fiber != null && <List.Item.Detail.Metadata.Label title="Fiber" text={`${scaled.fiber} g`} />}
          {scaled.sugar != null && <List.Item.Detail.Metadata.Label title="Sugar" text={`${scaled.sugar} g`} />}
          {scaled.sodium != null && <List.Item.Detail.Metadata.Label title="Sodium" text={`${scaled.sodium} mg`} />}
          <List.Item.Detail.Metadata.Separator />
          <List.Item.Detail.Metadata.Label
            title="Amount"
            text={
              formatServingWithQuantity(serving, quantity) +
              (item.portionPrior && item.portionPrior.quantity === quantity ? " (your usual)" : "")
            }
          />
          <List.Item.Detail.Metadata.TagList title="Confidence">
            <List.Item.Detail.Metadata.TagList.Item text={confidence.label} color={confidence.color} />
          </List.Item.Detail.Metadata.TagList>
          {source && <List.Item.Detail.Metadata.Label title="Source" text={SOURCE_LABELS[source]} />}
          {tokenBalance && (
            <List.Item.Detail.Metadata.Label
              title="AI Allowance"
              text={`${Math.round(tokenBalance.used / 1000)}k of ${Math.round(tokenBalance.limit / 1000)}k used this month`}
            />
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
}
