import { getOpenTodoClient } from "../api/instance";
import {
  habitCheckIns,
  habitTargetProgress,
  isHabitDueToday,
} from "../lib/habits";
import { getLocalToday, getLocalTimeZone } from "../lib/dates";
import { safeText } from "../lib/e2ee";
import {
  WorkspacePartitioner,
  isWorkspaceFeatureEnabled,
} from "../lib/workspaces";
import { resolveToolWorkspace } from "./get-workspaces";

type Input = {
  /** Optional workspace name or ID. Defaults to active workspace. */
  workspace?: string;
  /** Set true to include graduated habits in addition to active habits */
  includeGraduated?: boolean;
};

export default async function getHabitsTool(input: Input = {}) {
  const client = getOpenTodoClient();
  const tz = getLocalTimeZone();
  const [workspaces, projects, tasks, { habits, today = getLocalToday() }] =
    await Promise.all([
      client.listWorkspaces(),
      client.listProjects(),
      client.listTasks(),
      client.listHabits({ graduated: input.includeGraduated, timezone: tz }),
    ]);

  const targetWs = await resolveToolWorkspace(workspaces, input.workspace);
  if (targetWs && !isWorkspaceFeatureEnabled(targetWs, "habits")) {
    return { workspace: safeText(targetWs.name), disabled: true, habits: [] };
  }

  const partitioner = new WorkspacePartitioner(workspaces, projects, tasks);
  const wsId = targetWs?.id ?? partitioner.defaultWorkspaceId;
  const records = habitCheckIns(tasks, today);
  const scoped = partitioner.filterHabits(habits, wsId);

  return {
    workspace: safeText(targetWs?.name, "Default"),
    habits: scoped.map((h) => ({
      id: h.id,
      title: safeText(h.untrusted_text.title),
      tiny: h.untrusted_text.tiny ? safeText(h.untrusted_text.tiny) : null,
      anchor: h.untrusted_text.anchor
        ? safeText(h.untrusted_text.anchor)
        : null,
      rule: safeText(h.rule),
      pendingToday: isHabitDueToday(h, today, records.get(h.id)),
      atRisk: Boolean(h.at_risk),
      streak: h.streak,
      bestStreak: h.best_streak,
      strength: Math.round(h.strength),
      kept: `${h.kept}/${h.kept_of}`,
      amountGoal: h.amount
        ? `${h.today_amount ?? 0}/${h.amount} ${safeText(h.untrusted_text.unit)}`.trim()
        : null,
      targetGoal: h.target && h.period ? habitTargetProgress(h) : null,
    })),
  };
}
