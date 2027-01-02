import { formatLocalDateOnly } from "./date-utils";
import { ExistingCalendarEvent } from "./types";
import {
  computeDaySlideFrame,
  computeDayTransitionFrame,
  computeMonthDayZoomFrame,
  computeMonthFarMorphFrame,
  computeMonthSlideFrame,
  computeWeekDayZoomFrame,
  computeWeekMonthMorphFrame,
  computeWeekSlideFrame,
  DayLayoutTransition,
  detectConflicts,
  getDraftOccupiedEndDay,
  getExistingEventKey,
  MonthDayZoomTransition,
  MonthFarMorphTransition,
  MonthSlideTransition,
  WeekDayZoomTransition,
  WeekMonthMorphTransition,
  WeekSlideTransition,
} from "./viz";

function buildProgressSteps(count: number): number[] {
  return Array.from({ length: count }, (_, i) => Number(((i + 1) / count).toFixed(4)));
}

const FAST_SLIDE_STEPS = buildProgressSteps(8);
const LAYOUT_MORPH_STEPS = buildProgressSteps(14);
const CAMERA_MORPH_STEPS = buildProgressSteps(18);
export const FAST_SLIDE_FRAME_MS = 20;
export const MORPH_FRAME_MS = 24;

export type AnimatableVizKind = "conflict" | "same-day" | "week-timed" | "week-allday" | "month" | "far";

export type ActiveVizTransition =
  | {
      id: number;
      type: "day-split";
      direction: "enter-conflict" | "leave-conflict";
      dayKey: string;
      fromStart: Date;
      fromEnd: Date;
      toStart: Date;
      toEnd: Date;
      splitEventKeys: string[];
      overlapLabel?: string;
      stepIndex: number;
    }
  | {
      id: number;
      type: "week-day-zoom";
      direction: "week-to-day" | "day-to-week";
      focusDayKey: string;
      weekDayKey: string;
      fromStart: Date;
      fromEnd: Date;
      toStart: Date;
      toEnd: Date;
      daySideConflict: boolean;
      splitEventKeys: string[];
      overlapLabel?: string;
      stepIndex: number;
    }
  | {
      id: number;
      type: "week-month-morph";
      direction: "week-to-month" | "month-to-week";
      weekMode: "timed" | "allday";
      weekDayKey: string;
      monthDayKey: string;
      fromStart: Date;
      fromEnd: Date;
      toStart: Date;
      toEnd: Date;
      monthSideConflict: boolean;
      overlapLabel?: string;
      stepIndex: number;
    }
  | {
      id: number;
      type: "month-day-zoom";
      direction: "month-to-day" | "day-to-month";
      monthVariant: "month" | "far";
      monthDayKey: string;
      dayKey: string;
      fromStart: Date;
      fromEnd: Date;
      toStart: Date;
      toEnd: Date;
      daySideConflict: boolean;
      splitEventKeys: string[];
      overlapLabel?: string;
      startZoomT?: number;
      stepIndex: number;
    }
  | {
      id: number;
      type: "month-far-morph";
      direction: "month-to-far" | "far-to-month";
      fromDayKey: string;
      toDayKey: string;
      stepIndex: number;
    }
  | {
      id: number;
      type: "day-slide";
      dayKey: string;
      fromStart: Date;
      fromEnd: Date;
      toStart: Date;
      toEnd: Date;
      hasConflict: boolean;
      splitEventKeys: string[];
      overlapLabel?: string;
      pageDir: -1 | 0 | 1;
      stepIndex: number;
    }
  | {
      id: number;
      type: "week-slide";
      targetKind: "week-timed" | "week-allday";
      fromDayKey: string;
      toDayKey: string;
      fromStart: Date;
      fromEnd: Date;
      toStart: Date;
      toEnd: Date;
      stepIndex: number;
    }
  | {
      id: number;
      type: "month-slide";
      targetKind: "month" | "far";
      fromDayKey: string;
      toDayKey: string;
      stepIndex: number;
    };

export interface VizViewSnapshot {
  dayKey: string;
  kind: AnimatableVizKind;
  startMs: number;
  endMs: number;
  visualStart: Date;
  visualEnd: Date;
  splitEventKeys: string[];
  overlapLabel?: string;
  /** Live zoom progress when inside a month-day-zoom so mid-flight Esc reverses cleanly. */
  currentZoomT?: number;
  /** Live slide progress when inside week-slide or month-slide for seamless reversals. */
  currentSlideT?: number;
  slideOriginDayKey?: string;
}

export interface TransitionControllerState {
  generation: number;
  active: ActiveVizTransition | null;
  prevSnapshot: VizViewSnapshot | null;
}

export interface TransitionDraftShape {
  isAllDay: boolean;
  startDate: Date;
  endDate: Date;
  sourceTimezone: string | null;
  alternateDates: string[];
}

export interface TransitionPlanInput {
  draft: TransitionDraftShape;
  existingEvents: ExistingCalendarEvent[];
  now: Date;
  forceDayView: boolean;
  preferMonthView: boolean;
}

export interface VizTransitionPlan {
  effectiveTransition: ActiveVizTransition | null;
  dayFrame: DayLayoutTransition | null;
  weekDayZoomFrame: WeekDayZoomTransition | null;
  weekSlideFrame: WeekSlideTransition | null;
  monthSlideFrame: MonthSlideTransition | null;
  weekMonthMorphFrame: WeekMonthMorphTransition | null;
  monthDayZoomFrame: MonthDayZoomTransition | null;
  monthFarMorphFrame: MonthFarMorphTransition | null;
  snapshot: VizViewSnapshot | null;
}

export function diffDaysLocal(a: Date, b: Date): number {
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86_400_000);
}

export function getTransitionSteps(type: ActiveVizTransition["type"]): number[] {
  if (type === "week-day-zoom" || type === "week-month-morph" || type === "month-day-zoom") {
    return CAMERA_MORPH_STEPS;
  }
  if (type === "day-split" || type === "month-far-morph") {
    return LAYOUT_MORPH_STEPS;
  }
  return FAST_SLIDE_STEPS;
}

export function getTransitionFrameMs(type: ActiveVizTransition["type"]): number {
  if (type === "day-slide" || type === "week-slide" || type === "month-slide") {
    return FAST_SLIDE_FRAME_MS;
  }
  return MORPH_FRAME_MS;
}

function findStepIndexForProgress(steps: number[], targetProgress: number): number {
  const clamped = Math.max(0, Math.min(0.95, targetProgress));
  for (let i = 0; i < steps.length - 1; i++) {
    if (steps[i] >= clamped) return i;
  }
  return Math.max(0, steps.length - 2);
}

export function shouldStartInMonthView(
  draft: TransitionDraftShape,
  forceDayView: boolean,
  now: Date = new Date(),
): boolean {
  if (forceDayView) return false;
  const deltaDays = diffDaysLocal(now, draft.startDate);
  const occEndDay = getDraftOccupiedEndDay(draft.startDate, draft.endDate, draft.isAllDay);
  const spanDays = Math.max(1, diffDaysLocal(draft.startDate, occEndDay) + 1);
  const dayKey = formatLocalDateOnly(draft.startDate);
  const occEndDayKey = formatLocalDateOnly(occEndDay);
  const crossesMidnightTimed = !draft.isAllDay && dayKey !== occEndDayKey;
  if (draft.sourceTimezone && !draft.isAllDay) return false;
  if (crossesMidnightTimed && spanDays <= 2) return false;
  if (spanDays > 1) return false;
  if (draft.alternateDates.length > 0 && deltaDays >= 0 && deltaDays <= 21) return false;
  return deltaDays < -2 || deltaDays > 6;
}

/**
 * Pure, conflict-independent primary action decision:
 * Enter opens Day View ONLY for timed calendar/month/far/ambiguous overview screens,
 * never flipping based on late-arriving conflict data (P1 #2, P2 #3).
 */
export function computeCanOpenDayView(
  draft: TransitionDraftShape,
  forceDayView: boolean,
  preferMonthView: boolean,
  now: Date = new Date(),
): boolean {
  if (forceDayView || draft.isAllDay) return false;
  if (preferMonthView) return true;

  const deltaDays = diffDaysLocal(now, draft.startDate);
  const occEndDay = getDraftOccupiedEndDay(draft.startDate, draft.endDate, draft.isAllDay);
  const spanDays = Math.max(1, diffDaysLocal(draft.startDate, occEndDay) + 1);
  const dayKey = formatLocalDateOnly(draft.startDate);
  const occEndDayKey = formatLocalDateOnly(occEndDay);
  const crossesMidnightTimed = dayKey !== occEndDayKey;

  if (draft.sourceTimezone) return false;
  if (crossesMidnightTimed && spanDays <= 2) return false;
  if (spanDays > 1) return false;
  if (draft.alternateDates.length > 0 && deltaDays >= 0 && deltaDays <= 21) return true;
  if (deltaDays >= -2 && deltaDays <= 6) return false;
  return true;
}

export function classifyAnimatableVizKind(
  draft: TransitionDraftShape,
  hasTimedConflict: boolean,
  forceDayView: boolean,
  preferMonthView: boolean,
  now: Date,
): AnimatableVizKind | null {
  const dayKey = formatLocalDateOnly(draft.startDate);
  const occEndDay = getDraftOccupiedEndDay(draft.startDate, draft.endDate, draft.isAllDay);
  const occEndDayKey = formatLocalDateOnly(occEndDay);
  const deltaDays = diffDaysLocal(now, draft.startDate);
  const spanDays = Math.max(1, diffDaysLocal(draft.startDate, occEndDay) + 1);
  const crossesMidnightTimed = !draft.isAllDay && dayKey !== occEndDayKey;
  const hasAlternates = draft.alternateDates.length > 0;
  const isNearTerm = deltaDays >= -2 && deltaDays <= 6;
  const isFar = deltaDays > 90 || draft.startDate.getFullYear() > now.getFullYear() + (now.getMonth() >= 10 ? 1 : 0);

  if (forceDayView && !draft.isAllDay) {
    return hasTimedConflict ? "conflict" : "same-day";
  }
  if (preferMonthView && !(draft.isAllDay && spanDays > 1)) {
    return isFar ? "far" : "month";
  }
  if (draft.sourceTimezone && !draft.isAllDay) {
    return null;
  }
  if (crossesMidnightTimed && spanDays <= 2) {
    return null;
  }
  if (spanDays > 1) {
    return null;
  }
  if (hasAlternates && deltaDays >= 0 && deltaDays <= 21) {
    return null;
  }
  if (!draft.isAllDay && hasTimedConflict && isNearTerm) {
    return "conflict";
  }
  if (deltaDays === 0 && !draft.isAllDay) {
    return "same-day";
  }
  if (isNearTerm && !draft.isAllDay) {
    return "week-timed";
  }
  if (isNearTerm && draft.isAllDay) {
    return "week-allday";
  }
  if (isFar) {
    return "far";
  }
  return "month";
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type ActiveVizTransitionInput = DistributiveOmit<ActiveVizTransition, "id">;

export function createTransitionControllerState(
  initialActive: ActiveVizTransitionInput | null = null,
): TransitionControllerState {
  if (!initialActive) {
    return { generation: 0, active: null, prevSnapshot: null };
  }
  return {
    generation: 1,
    active: { ...initialActive, id: 1 } as ActiveVizTransition,
    prevSnapshot: null,
  };
}

export function advanceTransitionTick(
  state: TransitionControllerState,
  transitionId: number,
  expectedStepIndex: number,
): { nextState: TransitionControllerState; changed: boolean } {
  const active = state.active;
  if (!active || active.id !== transitionId || active.stepIndex !== expectedStepIndex) {
    return { nextState: state, changed: false };
  }
  const steps = getTransitionSteps(active.type);
  const nextStep = active.stepIndex + 1;
  if (nextStep >= steps.length) {
    return {
      nextState: { ...state, active: null },
      changed: true,
    };
  }
  return {
    nextState: {
      ...state,
      active: { ...active, stepIndex: nextStep },
    },
    changed: true,
  };
}

export function applyReturnedDaySnapshot(
  state: TransitionControllerState,
  returnedSnapshot: VizViewSnapshot,
): TransitionControllerState {
  return {
    generation: state.generation + 1,
    active: null,
    prevSnapshot: returnedSnapshot,
  };
}

export function resetTransitionController(state: TransitionControllerState): TransitionControllerState {
  return {
    generation: state.generation + 1,
    active: null,
    prevSnapshot: null,
  };
}

export function clearActiveTransitionOnly(state: TransitionControllerState): TransitionControllerState {
  return {
    generation: state.generation + 1,
    active: null,
    prevSnapshot: state.prevSnapshot,
  };
}

export function planVizTransition(
  state: TransitionControllerState,
  input: TransitionPlanInput,
): { nextState: TransitionControllerState; plan: VizTransitionPlan } {
  const emptyPlan: VizTransitionPlan = {
    effectiveTransition: null,
    dayFrame: null,
    weekDayZoomFrame: null,
    weekSlideFrame: null,
    monthSlideFrame: null,
    weekMonthMorphFrame: null,
    monthDayZoomFrame: null,
    monthFarMorphFrame: null,
    snapshot: null,
  };

  const { draft, existingEvents, now, forceDayView, preferMonthView } = input;
  const conflicts = detectConflicts(draft.startDate, draft.endDate, draft.isAllDay, existingEvents);
  const hasTimedConflict = !draft.isAllDay && conflicts.overlappingTimed.length > 0;
  const targetKind = classifyAnimatableVizKind(draft, hasTimedConflict, forceDayView, preferMonthView, now);

  if (!targetKind) {
    return {
      nextState: {
        generation: state.active ? state.generation + 1 : state.generation,
        active: null,
        prevSnapshot: null,
      },
      plan: emptyPlan,
    };
  }

  const dayKey = formatLocalDateOnly(draft.startDate);
  const startMs = draft.startDate.getTime();
  const endMs = draft.endDate.getTime();
  const splitEventKeys = conflicts.overlappingTimed.map((c) => getExistingEventKey(c.event));
  const overlapLabel = hasTimedConflict
    ? conflicts.overlappingTimed.length === 1
      ? `${conflicts.overlappingTimed[0].overlapMinutes}m Overlap`
      : `${conflicts.overlappingTimed.length} Overlaps`
    : undefined;

  const isTargetDayView = targetKind === "conflict" || targetKind === "same-day";
  const isTargetWeekView = targetKind === "week-timed" || targetKind === "week-allday";
  const isTargetMonthLike = targetKind === "month" || targetKind === "far";

  const currentTransition = state.active;
  const prev = state.prevSnapshot;
  let nextGen = state.generation;
  let effectiveTransition: ActiveVizTransition | null = null;

  const spawn = (tr: ActiveVizTransitionInput): ActiveVizTransition => {
    nextGen += 1;
    return { ...tr, id: nextGen } as ActiveVizTransition;
  };

  // 1) Continue the authoritative in-flight transition if it still targets the current state.
  if (
    currentTransition &&
    currentTransition.type === "day-split" &&
    currentTransition.dayKey === dayKey &&
    ((currentTransition.direction === "leave-conflict" && targetKind === "same-day") ||
      (currentTransition.direction === "enter-conflict" && targetKind === "conflict"))
  ) {
    effectiveTransition = {
      ...currentTransition,
      toStart: draft.startDate,
      toEnd: draft.endDate,
      splitEventKeys: targetKind === "conflict" ? splitEventKeys : currentTransition.splitEventKeys,
      overlapLabel: targetKind === "conflict" ? overlapLabel : currentTransition.overlapLabel,
    };
  } else if (
    currentTransition &&
    currentTransition.type === "week-day-zoom" &&
    ((currentTransition.direction === "week-to-day" && isTargetDayView && currentTransition.focusDayKey === dayKey) ||
      (currentTransition.direction === "day-to-week" &&
        targetKind === "week-timed" &&
        currentTransition.weekDayKey === dayKey))
  ) {
    effectiveTransition = {
      ...currentTransition,
      toStart: draft.startDate,
      toEnd: draft.endDate,
      daySideConflict:
        currentTransition.direction === "week-to-day" ? targetKind === "conflict" : currentTransition.daySideConflict,
      splitEventKeys: currentTransition.direction === "week-to-day" ? splitEventKeys : currentTransition.splitEventKeys,
      overlapLabel: currentTransition.direction === "week-to-day" ? overlapLabel : currentTransition.overlapLabel,
    };
  } else if (
    currentTransition &&
    currentTransition.type === "week-month-morph" &&
    ((currentTransition.direction === "week-to-month" &&
      targetKind === "month" &&
      currentTransition.monthDayKey === dayKey) ||
      (currentTransition.direction === "month-to-week" &&
        isTargetWeekView &&
        currentTransition.weekDayKey === dayKey &&
        currentTransition.weekMode === (targetKind === "week-allday" ? "allday" : "timed")))
  ) {
    effectiveTransition = {
      ...currentTransition,
      toStart: draft.startDate,
      toEnd: draft.endDate,
      monthSideConflict:
        currentTransition.direction === "week-to-month" ? hasTimedConflict : currentTransition.monthSideConflict,
      overlapLabel: currentTransition.direction === "week-to-month" ? overlapLabel : currentTransition.overlapLabel,
    };
  } else if (
    currentTransition &&
    currentTransition.type === "month-day-zoom" &&
    ((currentTransition.direction === "month-to-day" && isTargetDayView && currentTransition.dayKey === dayKey) ||
      (currentTransition.direction === "day-to-month" && isTargetMonthLike && currentTransition.monthDayKey === dayKey))
  ) {
    effectiveTransition = {
      ...currentTransition,
      toStart: draft.startDate,
      toEnd: draft.endDate,
      daySideConflict:
        currentTransition.direction === "month-to-day" ? targetKind === "conflict" : currentTransition.daySideConflict,
      splitEventKeys:
        currentTransition.direction === "month-to-day" ? splitEventKeys : currentTransition.splitEventKeys,
      overlapLabel: currentTransition.direction === "month-to-day" ? overlapLabel : currentTransition.overlapLabel,
    };
  } else if (
    currentTransition &&
    currentTransition.type === "month-far-morph" &&
    ((currentTransition.direction === "month-to-far" &&
      targetKind === "far" &&
      currentTransition.toDayKey === dayKey) ||
      (currentTransition.direction === "far-to-month" &&
        targetKind === "month" &&
        currentTransition.toDayKey === dayKey))
  ) {
    effectiveTransition = currentTransition;
  } else if (
    currentTransition &&
    currentTransition.type === "day-slide" &&
    isTargetDayView &&
    currentTransition.dayKey === dayKey &&
    currentTransition.hasConflict === (targetKind === "conflict") &&
    currentTransition.toStart.getTime() === startMs &&
    currentTransition.toEnd.getTime() === endMs
  ) {
    effectiveTransition = {
      ...currentTransition,
      splitEventKeys,
      overlapLabel,
    };
  } else if (
    currentTransition &&
    currentTransition.type === "week-slide" &&
    isTargetWeekView &&
    currentTransition.targetKind === targetKind &&
    currentTransition.toDayKey === dayKey &&
    currentTransition.toStart.getTime() === startMs &&
    currentTransition.toEnd.getTime() === endMs
  ) {
    effectiveTransition = currentTransition;
  } else if (
    currentTransition &&
    currentTransition.type === "month-slide" &&
    isTargetMonthLike &&
    currentTransition.targetKind === targetKind &&
    currentTransition.toDayKey === dayKey
  ) {
    effectiveTransition = currentTransition;
  } else if (prev) {
    // 2) Target changed — start a fresh transition with a new generation ID, preserving displayed geometry.
    const wasDayView = prev.kind === "conflict" || prev.kind === "same-day";
    const wasWeekView = prev.kind === "week-timed" || prev.kind === "week-allday";
    const wasMonthLike = prev.kind === "month" || prev.kind === "far";

    if (wasWeekView && targetKind === "month") {
      effectiveTransition = spawn({
        type: "week-month-morph",
        direction: "week-to-month",
        weekMode: prev.kind === "week-allday" ? "allday" : "timed",
        weekDayKey: prev.dayKey,
        monthDayKey: dayKey,
        fromStart: prev.visualStart,
        fromEnd: prev.visualEnd,
        toStart: draft.startDate,
        toEnd: draft.endDate,
        monthSideConflict: hasTimedConflict,
        overlapLabel,
        stepIndex: 0,
      });
    } else if (prev.kind === "month" && isTargetWeekView) {
      effectiveTransition = spawn({
        type: "week-month-morph",
        direction: "month-to-week",
        weekMode: targetKind === "week-allday" ? "allday" : "timed",
        weekDayKey: dayKey,
        monthDayKey: prev.dayKey,
        fromStart: prev.visualStart,
        fromEnd: prev.visualEnd,
        toStart: draft.startDate,
        toEnd: draft.endDate,
        monthSideConflict: Boolean(prev.overlapLabel),
        overlapLabel: prev.overlapLabel,
        stepIndex: 0,
      });
    } else if (prev.kind === "week-timed" && isTargetDayView) {
      effectiveTransition = spawn({
        type: "week-day-zoom",
        direction: "week-to-day",
        focusDayKey: dayKey,
        weekDayKey: prev.dayKey,
        fromStart: prev.visualStart,
        fromEnd: prev.visualEnd,
        toStart: draft.startDate,
        toEnd: draft.endDate,
        daySideConflict: targetKind === "conflict",
        splitEventKeys,
        overlapLabel,
        stepIndex: 0,
      });
    } else if (wasDayView && targetKind === "week-timed") {
      effectiveTransition = spawn({
        type: "week-day-zoom",
        direction: "day-to-week",
        focusDayKey: prev.dayKey,
        weekDayKey: dayKey,
        fromStart: prev.visualStart,
        fromEnd: prev.visualEnd,
        toStart: draft.startDate,
        toEnd: draft.endDate,
        daySideConflict: prev.kind === "conflict",
        splitEventKeys: prev.splitEventKeys,
        overlapLabel: prev.overlapLabel,
        stepIndex: 0,
      });
    } else if (wasMonthLike && isTargetDayView) {
      effectiveTransition = spawn({
        type: "month-day-zoom",
        direction: "month-to-day",
        monthVariant: prev.kind === "far" ? "far" : "month",
        monthDayKey: prev.dayKey,
        dayKey,
        fromStart: prev.visualStart,
        fromEnd: prev.visualEnd,
        toStart: draft.startDate,
        toEnd: draft.endDate,
        daySideConflict: targetKind === "conflict",
        splitEventKeys,
        overlapLabel,
        startZoomT: prev.currentZoomT ?? 0,
        stepIndex: 0,
      });
    } else if (wasDayView && isTargetMonthLike) {
      const startZoomT = prev.currentZoomT ?? 1;
      // If Esc was pressed when the entry zoom had barely started, settle immediately without a jump.
      if (startZoomT > 0.02) {
        effectiveTransition = spawn({
          type: "month-day-zoom",
          direction: "day-to-month",
          monthVariant: targetKind === "far" ? "far" : "month",
          monthDayKey: dayKey,
          dayKey: prev.dayKey,
          fromStart: prev.visualStart,
          fromEnd: prev.visualEnd,
          toStart: draft.startDate,
          toEnd: draft.endDate,
          daySideConflict: prev.kind === "conflict",
          splitEventKeys: prev.splitEventKeys,
          overlapLabel: prev.overlapLabel,
          startZoomT,
          stepIndex: 0,
        });
      }
    } else if (prev.kind === "month" && targetKind === "far") {
      effectiveTransition = spawn({
        type: "month-far-morph",
        direction: "month-to-far",
        fromDayKey: prev.dayKey,
        toDayKey: dayKey,
        stepIndex: 0,
      });
    } else if (prev.kind === "far" && targetKind === "month") {
      effectiveTransition = spawn({
        type: "month-far-morph",
        direction: "far-to-month",
        fromDayKey: prev.dayKey,
        toDayKey: dayKey,
        stepIndex: 0,
      });
    } else if (wasDayView && isTargetDayView && prev.dayKey === dayKey && prev.kind !== targetKind) {
      const direction = targetKind === "same-day" ? "leave-conflict" : "enter-conflict";
      effectiveTransition = spawn({
        type: "day-split",
        direction,
        dayKey,
        fromStart: prev.visualStart,
        fromEnd: prev.visualEnd,
        toStart: draft.startDate,
        toEnd: draft.endDate,
        splitEventKeys: direction === "leave-conflict" ? prev.splitEventKeys : splitEventKeys,
        overlapLabel: direction === "leave-conflict" ? prev.overlapLabel : overlapLabel,
        stepIndex: 0,
      });
    } else if (
      wasDayView &&
      isTargetDayView &&
      (prev.dayKey !== dayKey || prev.startMs !== startMs || prev.endMs !== endMs)
    ) {
      const pageDir: -1 | 0 | 1 = prev.dayKey === dayKey ? 0 : dayKey > prev.dayKey ? 1 : -1;
      effectiveTransition = spawn({
        type: "day-slide",
        dayKey,
        fromStart: prev.visualStart,
        fromEnd: prev.visualEnd,
        toStart: draft.startDate,
        toEnd: draft.endDate,
        hasConflict: targetKind === "conflict",
        splitEventKeys,
        overlapLabel,
        pageDir,
        stepIndex: 0,
      });
    } else if (
      (targetKind === "week-timed" || targetKind === "week-allday") &&
      prev.kind === targetKind &&
      (prev.dayKey !== dayKey || prev.startMs !== startMs || prev.endMs !== endMs)
    ) {
      const isDirectReverse =
        prev.slideOriginDayKey === dayKey &&
        prev.currentSlideT !== undefined &&
        prev.currentSlideT > 0 &&
        prev.currentSlideT < 0.99;
      const startStep = isDirectReverse ? findStepIndexForProgress(FAST_SLIDE_STEPS, 1 - prev.currentSlideT!) : 0;
      effectiveTransition = spawn({
        type: "week-slide",
        targetKind,
        fromDayKey: prev.dayKey,
        toDayKey: dayKey,
        fromStart: prev.visualStart,
        fromEnd: prev.visualEnd,
        toStart: draft.startDate,
        toEnd: draft.endDate,
        stepIndex: startStep,
      });
    } else if ((targetKind === "month" || targetKind === "far") && prev.kind === targetKind && prev.dayKey !== dayKey) {
      const isDirectReverse =
        prev.slideOriginDayKey === dayKey &&
        prev.currentSlideT !== undefined &&
        prev.currentSlideT > 0 &&
        prev.currentSlideT < 0.99;
      const startStep = isDirectReverse ? findStepIndexForProgress(FAST_SLIDE_STEPS, 1 - prev.currentSlideT!) : 0;
      effectiveTransition = spawn({
        type: "month-slide",
        targetKind,
        fromDayKey: prev.dayKey,
        toDayKey: dayKey,
        stepIndex: startStep,
      });
    }
  }

  let dayFrame: DayLayoutTransition | null = null;
  let weekDayZoomFrame: WeekDayZoomTransition | null = null;
  let weekSlideFrame: WeekSlideTransition | null = null;
  let monthSlideFrame: MonthSlideTransition | null = null;
  let weekMonthMorphFrame: WeekMonthMorphTransition | null = null;
  let monthDayZoomFrame: MonthDayZoomTransition | null = null;
  let monthFarMorphFrame: MonthFarMorphTransition | null = null;

  let isFinalStep = false;
  if (effectiveTransition) {
    const steps = getTransitionSteps(effectiveTransition.type);
    const clampedIdx = Math.min(effectiveTransition.stepIndex, steps.length - 1);
    const progress = steps[clampedIdx];
    isFinalStep = clampedIdx >= steps.length - 1;

    if (effectiveTransition.type === "day-split") {
      dayFrame = computeDayTransitionFrame(
        effectiveTransition.direction,
        progress,
        effectiveTransition.fromStart,
        effectiveTransition.fromEnd,
        effectiveTransition.toStart,
        effectiveTransition.toEnd,
        effectiveTransition.splitEventKeys,
        effectiveTransition.overlapLabel,
      );
    } else if (effectiveTransition.type === "day-slide") {
      if (progress < 0.999) {
        dayFrame = computeDaySlideFrame(
          progress,
          effectiveTransition.fromStart,
          effectiveTransition.fromEnd,
          effectiveTransition.toStart,
          effectiveTransition.toEnd,
          effectiveTransition.hasConflict,
          effectiveTransition.splitEventKeys,
          effectiveTransition.overlapLabel,
          effectiveTransition.pageDir,
        );
      }
    } else if (effectiveTransition.type === "week-day-zoom") {
      if (progress < 0.999) {
        weekDayZoomFrame = computeWeekDayZoomFrame(
          effectiveTransition.direction,
          progress,
          effectiveTransition.focusDayKey,
          effectiveTransition.weekDayKey,
          effectiveTransition.fromStart,
          effectiveTransition.fromEnd,
          effectiveTransition.toStart,
          effectiveTransition.toEnd,
          effectiveTransition.daySideConflict,
          effectiveTransition.splitEventKeys,
          effectiveTransition.overlapLabel,
        );
      }
    } else if (effectiveTransition.type === "week-month-morph") {
      if (progress < 0.999) {
        weekMonthMorphFrame = computeWeekMonthMorphFrame(
          effectiveTransition.direction,
          effectiveTransition.weekMode,
          progress,
          effectiveTransition.weekDayKey,
          effectiveTransition.monthDayKey,
          effectiveTransition.fromStart,
          effectiveTransition.fromEnd,
          effectiveTransition.toStart,
          effectiveTransition.toEnd,
          effectiveTransition.monthSideConflict,
          effectiveTransition.overlapLabel,
        );
      }
    } else if (effectiveTransition.type === "month-day-zoom") {
      if (progress < 0.999) {
        monthDayZoomFrame = computeMonthDayZoomFrame(
          effectiveTransition.direction,
          effectiveTransition.monthVariant,
          progress,
          effectiveTransition.monthDayKey,
          effectiveTransition.dayKey,
          effectiveTransition.fromStart,
          effectiveTransition.fromEnd,
          effectiveTransition.toStart,
          effectiveTransition.toEnd,
          effectiveTransition.daySideConflict,
          effectiveTransition.splitEventKeys,
          effectiveTransition.overlapLabel,
          effectiveTransition.startZoomT,
        );
      }
    } else if (effectiveTransition.type === "month-far-morph") {
      if (progress < 0.999) {
        monthFarMorphFrame = computeMonthFarMorphFrame(
          effectiveTransition.direction,
          progress,
          effectiveTransition.fromDayKey,
          effectiveTransition.toDayKey,
        );
      }
    } else if (effectiveTransition.type === "week-slide") {
      if (progress < 0.999) {
        weekSlideFrame = computeWeekSlideFrame(
          progress,
          effectiveTransition.fromDayKey,
          effectiveTransition.toDayKey,
          effectiveTransition.fromStart,
          effectiveTransition.fromEnd,
          effectiveTransition.toStart,
          effectiveTransition.toEnd,
        );
      }
    } else if (effectiveTransition.type === "month-slide") {
      if (progress < 0.999) {
        monthSlideFrame = computeMonthSlideFrame(
          progress,
          effectiveTransition.fromDayKey,
          effectiveTransition.toDayKey,
        );
      }
    }
  }

  const visualStart =
    dayFrame?.visualStartDate ??
    weekDayZoomFrame?.visualStartDate ??
    weekMonthMorphFrame?.visualStartDate ??
    monthDayZoomFrame?.visualStartDate ??
    weekSlideFrame?.visualStartDate ??
    draft.startDate;
  const visualEnd =
    dayFrame?.visualEndDate ??
    weekDayZoomFrame?.visualEndDate ??
    weekMonthMorphFrame?.visualEndDate ??
    monthDayZoomFrame?.visualEndDate ??
    weekSlideFrame?.visualEndDate ??
    draft.endDate;

  const snapshot: VizViewSnapshot = {
    dayKey,
    kind: targetKind,
    startMs,
    endMs,
    visualStart,
    visualEnd,
    splitEventKeys:
      targetKind === "conflict"
        ? splitEventKeys
        : effectiveTransition?.type === "day-split"
          ? effectiveTransition.splitEventKeys
          : [],
    overlapLabel: hasTimedConflict
      ? overlapLabel
      : effectiveTransition?.type === "day-split"
        ? effectiveTransition.overlapLabel
        : undefined,
    currentZoomT: monthDayZoomFrame ? monthDayZoomFrame.zoomT : isTargetDayView ? 1 : 0,
    currentSlideT: weekSlideFrame?.slideT ?? monthSlideFrame?.slideT,
    slideOriginDayKey: weekSlideFrame?.fromDayKey ?? monthSlideFrame?.fromDayKey,
  };

  const nextState: TransitionControllerState = {
    generation: nextGen,
    active: effectiveTransition && !isFinalStep ? effectiveTransition : null,
    prevSnapshot: snapshot,
  };

  return {
    nextState,
    plan: {
      effectiveTransition: effectiveTransition && !isFinalStep ? effectiveTransition : null,
      dayFrame,
      weekDayZoomFrame,
      weekSlideFrame,
      monthSlideFrame,
      weekMonthMorphFrame,
      monthDayZoomFrame,
      monthFarMorphFrame,
      snapshot,
    },
  };
}
