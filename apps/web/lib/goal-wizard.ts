import type { DomainKey } from "@lifeos/contracts";

const steps = ["sphere", "question", "details", "review"] as const;
export type GoalWizardStep = typeof steps[number];

export function goalWizardSteps(preset?: DomainKey): readonly GoalWizardStep[] {
  return preset ? steps.slice(1) : steps;
}

export function adjacentGoalWizardStep(step: GoalWizardStep, offset: -1 | 1, preset?: DomainKey): GoalWizardStep {
  const visible = goalWizardSteps(preset);
  return visible[visible.indexOf(step) + offset] ?? step;
}
