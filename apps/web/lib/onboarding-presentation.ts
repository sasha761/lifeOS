import { goalDecimalSchema, GOAL_PHASE_LABELS, LANGUAGE_LEVELS } from "@lifeos/contracts";
import type { DomainKey, OnboardingAnswers, OnboardingState, OnboardingStep, UserPreferences } from "@lifeos/contracts";
import { findOnboardingOption, LANGUAGE_LEVEL_UNIT_LABEL } from "@lifeos/domain/onboarding";
import type { OnboardingIssueField, OnboardingProposal } from "@lifeos/domain/onboarding";
import { plural } from "./dashboard-presentation.ts";
import { formatGoalNumber, goalUnitLabel } from "./goal-presentation.ts";
import { instantToLocalDate } from "./goal-time.ts";
import { formatDate } from "./user-preferences.ts";

/** Screens of the wizard (LFS-219, rhythm removed by LFS-222): spheres, one question per chosen sphere in registry order, summary. */
export function onboardingSteps(answers: Pick<OnboardingAnswers, "domains">): OnboardingStep[] {
  return ["domains", ...answers.domains, "summary"];
}
/** The step to show; a step that no longer exists (the sphere was deselected) falls back to the spheres. */
export function currentOnboardingStep(answers: OnboardingAnswers): OnboardingStep {
  return onboardingSteps(answers).includes(answers.step) ? answers.step : "domains";
}
export function isSphereStep(step: OnboardingStep): step is DomainKey {
  return step !== "domains" && step !== "summary";
}

export const GOAL_FORMS = ["цель", "цели", "целей"] as const;

function number(value: string, locale: string): string {
  const parsed = goalDecimalSchema.safeParse(value);
  return parsed.success ? formatGoalNumber(parsed.data, locale) : "—";
}
const level = (value: string) => /^[1-6]$/.test(value) ? LANGUAGE_LEVELS[Number(value) - 1]! : "—";

type NumericDraft = Extract<OnboardingProposal["draft"], { kind: "numeric" }>;

/** «500 → 3 000 $», «0 → 3 тренировок в неделю», «уровень A2 → B1 (2 → 3)»; a value not typed yet is «—». */
export function proposalRange(draft: NumericDraft, locale: string): string {
  if (draft.unit === "custom" && draft.unit_label === LANGUAGE_LEVEL_UNIT_LABEL) {
    return `уровень ${level(draft.baseline)} → ${level(draft.target)} (${draft.baseline || "—"} → ${draft.target || "—"})`;
  }
  const unit = goalUnitLabel(draft);
  return `${number(draft.baseline, locale)} → ${number(draft.target, locale)}${unit ? ` ${unit}` : ""}`;
}
export function proposalCounting(draft: OnboardingProposal["draft"], compact = false): string {
  if (draft.kind === "unmeasured") return `Отметка «${GOAL_PHASE_LABELS.achieved}»`;
  if (draft.measurement_mode === "current_value") return compact ? "Новое значение" : "Текущее значение — последняя отметка";
  if (draft.direction === "decrease") return compact ? "Платежи" : "Платежи уменьшают долг";
  return compact ? "Пополнения" : "Пополнения увеличивают накопления";
}
export function proposalDeadline(draft: OnboardingProposal["draft"], preferences: UserPreferences): string | null {
  return draft.due_at ? formatDate(new Date(draft.due_at), preferences) : null;
}
/** Summary line of mockup 41: counting mode, numeric range (where applicable) and dates. */
export function proposalLine({ draft }: OnboardingProposal, preferences: UserPreferences): string {
  const deadline = proposalDeadline(draft, preferences);
  const start = draft.starts_at ? formatDate(new Date(draft.starts_at), preferences) : null;
  const dates = start && deadline ? `${start} – ${deadline}` : start ? `с ${start}` : deadline ? `до ${deadline}` : "без срока";
  const range = draft.kind === "numeric" ? proposalRange(draft, preferences.locale) : null;
  return [proposalCounting(draft, true), range, dates].filter(Boolean).join(" · ");
}

/** Message next to the field a proposed goal needs fixed; the same rules as «Новая цель». */
export function issueMessage(field: OnboardingIssueField, proposal: Pick<OnboardingProposal, "domainKey" | "option" | "draft">): string {
  const option = proposal.option ? findOnboardingOption(proposal.domainKey, proposal.option) : null;
  const levels = option?.kind === "numeric" && option.unit.kind === "level";
  switch (field) {
    case "subject":
      if (option?.key === "own") return "Напишите цель своими словами (до 120 символов).";
      if (option?.key === "other") return "Напишите, какой язык (до 40 символов).";
      return option?.subject?.required ? "Заполните поле." : `Не длиннее ${option?.subject?.maxLength ?? 80} символов.`;
    case "starts_at": return "Дата начала должна быть не позже даты окончания.";
    case "due_at": return "Проверьте дату срока.";
    case "baseline":
      if (option?.kind === "numeric" && option.fixedTarget !== undefined) return "Укажите сумму долга больше нуля, до 2 знаков после запятой.";
      return levels ? "Выберите уровень сейчас." : option?.kind === "numeric" && option.unit.kind === "currency"
        ? "Укажите сумму: неотрицательное число, до 2 знаков после запятой." : "Укажите неотрицательное число.";
    case "target":
      if (levels) return "Выберите уровень выше нынешнего.";
      return proposal.draft.kind === "numeric" && proposal.draft.direction === "increase"
        ? "Цель должна быть больше значения «сейчас» и подходить единице."
        : "Цель должна быть меньше значения «сейчас» и подходить единице.";
  }
}


/**
 * Status chip of «Начальная настройка» in Settings (mockup 30, LFS-220): «пройдена 18.11.2026 · 4 цели», «не пройдена» or
 * «отклонена». N counts the goals the completed setup gave that are still in the account: goals of the wizard, or the
 * example goals still labelled «Пример» when the example was the choice; without any, only the date is shown.
 */
export function setupStatus(state: Pick<OnboardingState, "status" | "choice" | "completed_at" | "goals">, preferences: UserPreferences): { label: string; done: boolean } {
  if (state.status === "dismissed") return { label: "отклонена", done: false };
  if (state.status !== "completed" || state.completed_at === null) return { label: "не пройдена", done: false };
  const goals = state.choice === "example" ? state.goals.examples : state.goals.onboarding;
  const date = formatDate(new Date(state.completed_at), preferences);
  return { label: goals > 0 ? `пройдена ${date} · ${goals} ${plural(goals, ["цель", "цели", "целей"])}` : `пройдена ${date}`, done: true };
}

/** Calendar date of a deadline in the profile zone the wizard uses, for the native date field. */
export function deadlineDate(dueAt: string | null, timeZone: string): string {
  return dueAt ? instantToLocalDate(dueAt, timeZone) : "";
}
