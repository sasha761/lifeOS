import { describe, expect, it } from "vitest";
import { goalDetailsSchema } from "@lifeos/contracts";
import type { GoalPhase } from "@lifeos/contracts";
import { canMoveGoal, GOAL_COLUMNS, groupGoalsByColumn, parseGoalsView } from "../lib/goals-view.ts";

function goal(title: string, phase: GoalPhase, status = "active") {
  const createdAt = "2026-11-16T10:00:00Z";
  return goalDetailsSchema.parse({
    goal: { id: "4fe63a56-7a7f-4905-bdc3-c9dff1d439dc", user_id: "owner", title, domain_key: "finance", baseline: "0",
      target: "50", unit: "NOK", direction: "increase", phase, status, created_at: createdAt, updated_at: createdAt },
    progress: { methodology: { version: 1, mode: "manual", formula: "(current-baseline)/(target-baseline)",
      percentDecimals: 2, rounding: "half_up", clamped: true }, source: "manual", unit: "NOK", baseline: "0",
      target: "50", current: null, provenance: null, status: "insufficient_data", progressPercent: null,
      explanation: "Недостаточно данных", updatedAt: createdAt, measurementCount: 0 },
  });
}

describe("goals view", () => {
  it("reads only supported view names", () => {
    expect(parseGoalsView("board")).toBe("board");
    expect(parseGoalsView("list")).toBe("list");
    for (const invalid of [null, undefined, "Board", "", ["list"], 123]) expect(parseGoalsView(invalid)).toBeUndefined();
  });

  it("keeps goal order within a column and groups archived goals by status first", () => {
    const first = goal("Первая запись", "in_progress");
    const second = goal("Вторая запись", "in_progress");
    const planned = goal("Запланированная цель", "planned");
    const archived = goal("Архивная цель", "achieved", "archived");
    expect(groupGoalsByColumn([first, planned, archived, second])).toEqual({
      planned: [planned], in_progress: [first, second], paused: [], achieved: [], archived: [archived],
    });
  });

  it("allows every active transition except the current column and only allows moving into the archive", () => {
    for (const from of GOAL_COLUMNS) {
      expect(GOAL_COLUMNS.filter((to) => canMoveGoal(from, to))).toEqual(
        from === "archived" ? [] : GOAL_COLUMNS.filter((to) => to !== from),
      );
    }
  });
});
