import { describe, expect, it } from "vitest";
import { buildOnboardingGoals, buildOnboardingSphereGoals, emptyOnboardingAnswers, newOnboardingChoice } from "@lifeos/domain/onboarding";
import { adjacentGoalWizardStep, goalWizardSteps } from "../lib/goal-wizard.ts";

describe("new goal wizard", () => {
  it("moves forward and back in the four-step flow or starts with the question for a known sphere", () => {
    expect(goalWizardSteps()).toEqual(["sphere", "question", "details", "review"]);
    expect(goalWizardSteps("finance")).toEqual(["question", "details", "review"]);
    expect(adjacentGoalWizardStep("question", -1)).toBe("sphere");
    expect(adjacentGoalWizardStep("question", -1, "finance")).toBe("question");
    expect(adjacentGoalWizardStep("details", 1, "finance")).toBe("review");
    expect(adjacentGoalWizardStep("review", -1)).toBe("details");
  });

  it("builds and validates the same proposals as onboarding", () => {
    const choices = [{ ...newOnboardingChoice("finance", "debt"), baseline: "1 500" }, newOnboardingChoice("finance", "own")];
    const proposals = buildOnboardingSphereGoals("finance", choices);
    expect(proposals).toEqual(buildOnboardingGoals({ ...emptyOnboardingAnswers(), domains: ["finance"], spheres: { finance: { skipped: false, choices } } }));
    expect(proposals[0]?.input).toMatchObject({ baseline: "1500", target: "0", measurement_mode: "contributions" });
    expect(proposals[1]).toMatchObject({ input: null, issues: ["subject"] });
  });
});
