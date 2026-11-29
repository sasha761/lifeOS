import { describe, expect, it } from "vitest";
import { onboardingAnswersSchema } from "@lifeos/contracts";
import { buildOnboardingGoals, newOnboardingChoice } from "@lifeos/domain/onboarding";
import { currentOnboardingStep, deadlineDate, isSphereStep, issueMessage, onboardingSteps, proposalCounting, proposalLine, setupStatus } from "../lib/onboarding-presentation.ts";

const preferences = { timezone: "Europe/Oslo", locale: "ru" };
const base = { step: "domains", domains: ["languages", "finance"], spheres: {}, extra: [], unchecked: [] };

describe("onboarding wizard presentation (LFS-219)", () => {
  it("builds the step scale from the chosen spheres: 3 to 8 screens, without the rhythm (LFS-222)", () => {
    expect(onboardingSteps({ domains: ["finance"] })).toEqual(["domains", "finance", "summary"]);
    expect(onboardingSteps({ domains: ["languages", "finance", "work", "projects", "skills", "health"] })).toHaveLength(8);
    expect(onboardingSteps({ domains: ["languages", "finance", "work", "projects", "skills", "health"] }).filter(isSphereStep)).toHaveLength(6);
    // A step of a sphere that was deselected falls back to the first screen.
    expect(currentOnboardingStep({ ...onboardingAnswersSchema.parse(base), step: "health" })).toBe("domains");
    expect(currentOnboardingStep(onboardingAnswersSchema.parse({ ...base, step: "finance" }))).toBe("finance");
  });

  it("shows the way a goal is counted, language levels and «—» for a value not typed yet", () => {
    const answers = onboardingAnswersSchema.parse({ ...base, spheres: {
      languages: { skipped: false, choices: [{ ...newOnboardingChoice("languages", "norwegian"), baseline: "2", target: "3", due_at: "2027-05-31T21:59:59.999Z" }] },
      finance: { skipped: false, choices: [
        { ...newOnboardingChoice("finance", "emergency_fund"), currency: "USD", baseline: "500", target: "" },
        { ...newOnboardingChoice("finance", "debt"), baseline: "350" },
        { ...newOnboardingChoice("finance", "own"), subject: "Разобраться с бюджетом" },
      ] },
    } });
    const [language, money, debt, own] = buildOnboardingGoals(answers);
    expect(proposalLine(language!, preferences)).toBe("Новое значение · уровень A2 → B1 (2 → 3) · до 31.05.2027");
    expect(proposalLine(money!, preferences)).toBe("Пополнения · 500 → — $ · без срока");
    expect(proposalCounting(debt!.draft)).toBe("Платежи уменьшают долг");
    expect(proposalLine(own!, preferences)).toBe("Отметка «Достигнута» · без срока");
    expect(issueMessage("target", money!)).toMatch(/больше/);
  });

  it("shows a deadline as the calendar day in the profile zone (LFS-222: the wizard has no zone of its own)", () => {
    expect(deadlineDate("2027-06-30T21:59:59.999Z", "Europe/Oslo")).toBe("2027-06-30");
    expect(deadlineDate("2027-06-30T21:59:59.999Z", "Pacific/Auckland")).toBe("2027-07-01");
    expect(deadlineDate(null, "Europe/Oslo")).toBe("");
  });
});

describe("«Начальная настройка» in Settings (LFS-220)", () => {
  const goals = { total: 11, onboarding: 4, examples: 7 };
  const completedAt = "2026-11-18T23:30:00.000Z";
  it("names the status and counts the goals the completed setup gave that are still in the account", () => {
    // The date is the day in the account zone: 18.11 23:30 UTC is 19.11 00:30 in Oslo.
    expect(setupStatus({ status: "completed", choice: "wizard", completed_at: completedAt, goals }, preferences)).toEqual({ label: "пройдена 19.11.2026 · 4 цели", done: true });
    expect(setupStatus({ status: "completed", choice: "example", completed_at: completedAt, goals }, preferences).label).toBe("пройдена 19.11.2026 · 7 целей");
    expect(setupStatus({ status: "completed", choice: "example", completed_at: completedAt, goals: { ...goals, examples: 0 } }, preferences).label).toBe("пройдена 19.11.2026");
    expect(setupStatus({ status: "dismissed", choice: "blank", completed_at: null, goals }, preferences)).toEqual({ label: "отклонена", done: false });
    for (const status of ["not_started", "in_progress"] as const) expect(setupStatus({ status, choice: null, completed_at: null, goals }, preferences).label).toBe("не пройдена");
  });
});
