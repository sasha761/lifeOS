import { GOAL_PHASES } from "@lifeos/contracts";
import type { Goal, GoalDetails, GoalPhase } from "@lifeos/contracts";

export const GOALS_VIEW_COOKIE = "lifeos-goals-view";
export type GoalsView = "board" | "list";

export function parseGoalsView(value: unknown): GoalsView | undefined {
  return value === "board" || value === "list" ? value : undefined;
}

export const GOAL_COLUMNS = [...GOAL_PHASES, "archived"] as const;
export type GoalColumn = (typeof GOAL_COLUMNS)[number];

export function goalColumn(goal: Pick<Goal, "status" | "phase">): GoalColumn {
  return goal.status === "archived" ? "archived" : goal.phase;
}

export function groupGoalsByColumn(items: GoalDetails[]): Record<GoalColumn, GoalDetails[]> {
  const columns: Record<GoalColumn, GoalDetails[]> = { planned: [], in_progress: [], paused: [], achieved: [], archived: [] };
  for (const item of items) columns[goalColumn(item.goal)].push(item);
  return columns;
}

export function canMoveGoal(from: GoalColumn, to: GoalColumn): boolean {
  return from !== "archived" && from !== to;
}

export function goalPhaseCommand(id: string, phase: GoalPhase) {
  return { url: `/api/v1/goals/${id}`, method: "PATCH" as const, body: { phase } };
}
