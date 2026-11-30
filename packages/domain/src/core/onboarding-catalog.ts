import {
  createNumericGoalInputSchema, createUnmeasuredGoalInputSchema, DOMAIN_KEYS, GOAL_DESCRIPTION_MAX_LENGTH, goalDecimalSchema, LANGUAGE_LEVELS,
  ONBOARDING_CHOICE_LIMITS, ONBOARDING_LANGUAGE_MAX_LENGTH, ONBOARDING_NAME_MAX_LENGTH, ONBOARDING_OPTIONS, ONBOARDING_OWN_TITLE_MAX_LENGTH,
} from "@lifeos/contracts";
import type { CreateGoalInput, CreateNumericGoalInput, DomainKey, NumericGoal, OnboardingAnswers, OnboardingChoice } from "@lifeos/contracts";

/*
 * Question catalog v2 (LFS-227, ADR-012). Each option defines the goal kind, its fields and how progress is counted.
 * The browser imports this pure module through `@lifeos/domain/onboarding` for the live preview.
 */

/** Unit of a numeric template. */
export type OnboardingUnitSpec =
  | { kind: "fixed"; unit: NumericGoal["unit"]; unit_label: string | null }
  | { kind: "currency" }
  | { kind: "level" };
/** One number field of «Уточните цифры»: which goal value it is, its caption and the prefilled value. */
export type OnboardingNumberField = { field: "baseline" | "target"; label: string; initial: string };
export type OnboardingSubjectField = { label: string; placeholder: string; required: boolean; maxLength: number; multiline?: boolean };
export type OnboardingOption = {
  key: string;
  label: string;
  description: string | null;
  subject: OnboardingSubjectField | null;
  hint: string | null;
  title(values: { subject: string; target: string | null }): string;
} & ({
  kind: "numeric";
  direction: NumericGoal["direction"];
  unit: OnboardingUnitSpec;
  measurementMode?: NumericGoal["measurement_mode"];
  numbers: readonly [OnboardingNumberField] | readonly [OnboardingNumberField, OnboardingNumberField];
  fixedTarget?: string;
} | {
  kind: "unmeasured";
  dates?: "deadline" | "range";
  describeSubject?: boolean;
});
export type OnboardingQuestion = {
  domainKey: DomainKey;
  /** Step 1 card: what the sphere covers. */
  summary: string;
  question: string;
  lead: string;
  limit: number;
  /** cards: two columns with a description; chips: languages; tiles: Health, several choices. */
  layout: "cards" | "chips" | "tiles";
  options: readonly OnboardingOption[];
  /** Right panel note under «Что получится». */
  note: string | null;
};

export const LANGUAGE_LEVEL_UNIT_LABEL = "уровень (A1=1 … C2=6)";
const LEVEL = { kind: "level" } as const;
const CURRENCY = { kind: "currency" } as const;
const custom = (unit_label: string) => ({ kind: "fixed", unit: "custom", unit_label }) as const;
const NUMBERS_HINT = "Цифры можно поправить позже, пока у цели нет измерений.";
const now = (label = "Сейчас", initial = ""): OnboardingNumberField => ({ field: "baseline", label, initial });
const goal = (label = "Цель", initial = ""): OnboardingNumberField => ({ field: "target", label, initial });
const named = (label: string, placeholder: string, maxLength = ONBOARDING_NAME_MAX_LENGTH): OnboardingSubjectField =>
  ({ label, placeholder, required: false, maxLength });

/** Number as it appears inside a title: «10 000», «21,1»; null if the target is not a valid number yet. */
export function titleNumber(value: string | null): string | null {
  if (value === null) return null;
  const parsed = goalDecimalSchema.safeParse(value);
  if (!parsed.success) return null;
  const [integer = "0", fraction] = parsed.data.split(".");
  return new Intl.NumberFormat("ru").format(BigInt(integer)) + (fraction ? `,${fraction}` : "");
}
const pluralRules = new Intl.PluralRules("ru");
/** «3 раза», «5 раз», «2,5 раза»: Russian plural of a noun after a number. */
function counted(value: string | null, forms: { one: string; few: string; many: string; other: string }): string | null {
  const text = titleNumber(value);
  if (text === null) return null;
  const category = pluralRules.select(Number(value)) as keyof typeof forms;
  return `${text} ${forms[category] ?? forms.other}`;
}
const TIMES = { one: "раз", few: "раза", many: "раз", other: "раза" };
const HOURS = { one: "час", few: "часа", many: "часов", other: "часа" };
const quoted = (subject: string) => `«${subject}»`;

const OWN: OnboardingOption = {
  key: "own", kind: "unmeasured", label: "Свой вариант", description: "напишите цель своими словами",
  subject: { label: "Название цели", placeholder: "Напишите цель так, как сказали бы себе", required: true, maxLength: ONBOARDING_OWN_TITLE_MAX_LENGTH, multiline: true },
  hint: "Позже ассистент предложит сделать цель измеримой.", title: ({ subject }) => subject,
};

function skill(key: string, label: string): OnboardingOption {
  return { key, kind: "unmeasured", label, description: null, dates: "deadline", describeSubject: true,
    subject: named("Что именно хотите освоить", ""), hint: null, title: () => label };
}
function language(key: string, label: string): OnboardingOption {
  return {
    key, label, description: null, kind: "numeric", direction: "increase", unit: LEVEL, subject: null,
    numbers: [now("Ваш уровень сейчас"), goal("Хочу достичь")], hint: "Не знаете точно? Выберите ближе к правде, потом поправите.",
    title: ({ target }) => levelTitle(label, target),
  };
}
function levelTitle(language: string, target: string | null): string {
  const level = target === null ? undefined : LANGUAGE_LEVELS[Number(target) - 1];
  return level && /^[1-6]$/.test(target ?? "") ? `${language} до ${level}` : language;
}

/** Catalog in registry order, using the fields from ONBOARDING.md and mockups 38–41. */
export const ONBOARDING_QUESTIONS: Readonly<Record<DomainKey, OnboardingQuestion>> = Object.freeze({
  languages: {
    domainKey: "languages", summary: "уровень, слова, практика", question: "Какой язык вы учите и до какого уровня?",
    lead: "Выберите язык и укажите уровень или напишите цель своими словами.", limit: ONBOARDING_CHOICE_LIMITS.languages,
    layout: "chips", note: null,
    options: [
      language("english", "Английский"), language("norwegian", "Норвежский"), language("german", "Немецкий"), language("spanish", "Испанский"),
      { ...language("other", "Другой"), subject: { label: "Какой язык", placeholder: "Например, итальянский", required: true, maxLength: ONBOARDING_LANGUAGE_MAX_LENGTH },
        title: ({ subject, target }) => levelTitle(subject ? subject.charAt(0).toLocaleUpperCase("ru") + subject.slice(1) : "Язык", target) },
      OWN,
    ],
  },
  finance: {
    domainKey: "finance", summary: "накопления, долги, расходы", question: "Какая у вас финансовая цель на ближайшие полгода?",
    lead: "Можно выбрать до трёх. Каждый выбор станет отдельной целью.", limit: ONBOARDING_CHOICE_LIMITS.finance, layout: "cards", note: null,
    options: [
      { key: "emergency_fund", label: "Создать подушку безопасности", description: "запас на несколько месяцев расходов", kind: "numeric",
        direction: "increase", unit: CURRENCY, measurementMode: "contributions", subject: null,
        numbers: [goal("Сколько нужно"), now("Сколько уже есть", "0")], hint: null, title: () => "Подушка безопасности" },
      { key: "big_purchase", label: "Накопить на крупную покупку", description: "пополнения до нужной суммы", kind: "numeric",
        direction: "increase", unit: CURRENCY, measurementMode: "contributions",
        subject: named("На что копите", "Например, отпуск"), numbers: [goal("Сколько нужно"), now("Сколько уже есть", "0")], hint: null,
        title: ({ subject }) => subject ? `Накопить на ${subject}` : "Накопить на крупную покупку" },
      { key: "debt", label: "Закрыть долг или кредит", description: "платежи уменьшают долг до нуля", kind: "numeric", direction: "decrease",
        unit: CURRENCY, measurementMode: "contributions", fixedTarget: "0", subject: null,
        numbers: [now("Сумма долга")], hint: "Цель — 0. Каждый платёж уменьшает остаток долга.",
        title: () => "Закрыть долг" },
      { key: "invest", label: "Начать инвестировать", description: "пополнения до нужной суммы", kind: "numeric", direction: "increase",
        unit: CURRENCY, measurementMode: "contributions", subject: null,
        numbers: [goal("Сколько вложить"), now("Сколько уже вложено", "0")], hint: null, title: () => "Начать инвестировать" },
      { key: "spend_less", label: "Тратить меньше в месяц", description: "расходы за месяц, новое значение", kind: "numeric", direction: "decrease", unit: CURRENCY, subject: null,
        numbers: [now("Сколько тратите в месяц"), goal("Сколько хотите тратить")], hint: `Отмечайте расходы за месяц. ${NUMBERS_HINT}`,
        title: () => "Тратить меньше в месяц" },
      OWN,
    ],
  },
  work: {
    domainKey: "work", summary: "поиск работы, рост, обучение", question: "Что главное в работе на ближайшие полгода?",
    lead: "Выберите один вариант или напишите свой. Цифр здесь не нужно.", limit: ONBOARDING_CHOICE_LIMITS.work, layout: "cards", note: null,
    options: [
      { key: "job_search", label: "Найти новую работу", description: "отметите, когда найдёте", kind: "unmeasured", dates: "deadline",
        subject: named("В какой сфере ищете работу", "Например, frontend-разработка"), describeSubject: true,
        hint: "Воронка откликов появится в модуле «Поиск работы».", title: () => "Найти новую работу" },
      { key: "course", label: "Пройти курс или сертификат", description: "чему научиться, даты начала и окончания", kind: "unmeasured", dates: "range",
        subject: named("Чему хотите научиться", "Например, SQL для аналитики"), describeSubject: true,
        hint: "Когда закончите курс, отметьте цель достигнутой.",
        title: ({ subject }) => subject ? `Пройти курс: ${subject}` : "Пройти курс или сертификат" },
      { key: "books", label: "Прочитать книги по профессии", description: "список книг и срок", kind: "unmeasured", dates: "deadline",
        subject: { ...named("Какие книги хотите прочитать", "", GOAL_DESCRIPTION_MAX_LENGTH), multiline: true }, describeSubject: true,
        hint: "Список попадёт в описание цели.", title: () => "Прочитать книги по профессии" },
      { key: "practice", label: "Практика технологии", description: "какая технология и срок", kind: "unmeasured", dates: "deadline",
        subject: { ...named("Какая технология", "Например, TypeScript"), required: true }, describeSubject: true,
        hint: "Отметьте цель, когда освоите технологию.", title: ({ subject }) => subject ? `Практика ${subject}` : "Практика технологии" },
      OWN,
    ],
  },
  projects: {
    domainKey: "projects", summary: "личные проекты и их этапы", question: "Какой личный проект вы хотите продвинуть?",
    lead: "Выберите один вариант или напишите свой.", limit: ONBOARDING_CHOICE_LIMITS.projects, layout: "chips", note: null,
    options: [
      { key: "launch", label: "Запустить новый", description: null, kind: "unmeasured",
        subject: { ...named("Название проекта", "Например, сайт-портфолио"), required: true },
        hint: "Этапы, срок и задачи можно будет настроить на странице проекта.",
        title: ({ subject }) => subject ? `Запустить ${quoted(subject)}` : "Запустить новый проект" },
      { key: "finish", label: "Закончить начатый", description: null, kind: "unmeasured",
        subject: { ...named("Название проекта", "Например, сайт-портфолио"), required: true },
        hint: "Этапы, срок и задачи можно будет настроить на странице проекта.",
        title: ({ subject }) => subject ? `Закончить ${quoted(subject)}` : "Закончить начатый проект" },
      OWN,
    ],
  },
  skills: {
    domainKey: "skills", summary: "хобби и освоение навыков", question: "Какой навык хотите прокачать?",
    lead: "Выберите один вариант или напишите свой.", limit: ONBOARDING_CHOICE_LIMITS.skills, layout: "chips", note: null,
    options: [
      skill("chess", "Шахматы"), skill("programming", "Программирование"),
      skill("instrument", "Музыкальный инструмент"), skill("drawing", "Рисование"), OWN,
    ],
  },
  health: {
    domainKey: "health", summary: "тренировки, вес, сон, шаги", question: "Что для вас главное в здоровье сейчас?",
    lead: "Можно выбрать до трёх. Каждый выбор станет отдельной целью.", limit: ONBOARDING_CHOICE_LIMITS.health, layout: "tiles",
    note: "Цифры для измеримых целей можно поправить позже, пока у цели нет измерений.",
    options: [
      { key: "training", label: "Регулярные тренировки", description: null, kind: "numeric", direction: "increase", unit: custom("тренировок в неделю"), subject: null,
        numbers: [now("Сейчас", "0"), goal()], hint: NUMBERS_HINT,
        title: ({ target }) => { const times = counted(target, TIMES); return times ? `Тренировки ${times} в неделю` : "Регулярные тренировки"; } },
      { key: "weight", label: "Снизить вес", description: null, kind: "numeric", direction: "decrease", unit: custom("кг"), subject: null,
        numbers: [now(), goal()], hint: NUMBERS_HINT,
        title: ({ target }) => { const weight = titleNumber(target); return weight ? `Вес до ${weight} кг` : "Снизить вес"; } },
      { key: "sleep", label: "Больше спать", description: null, kind: "numeric", direction: "increase", unit: custom("часов сна"), subject: null,
        numbers: [now(), goal()], hint: NUMBERS_HINT,
        title: ({ target }) => { const hours = counted(target, HOURS); return hours ? `Спать ${hours}` : "Больше спать"; } },
      { key: "walk", label: "Больше ходить пешком", description: null, kind: "numeric", direction: "increase", unit: custom("шагов в день"), subject: null,
        numbers: [now(), goal()], hint: NUMBERS_HINT,
        title: ({ target }) => { const steps = counted(target, { one: "шаг", few: "шага", many: "шагов", other: "шага" }); return steps ? `Ходить ${steps} в день` : "Больше ходить пешком"; } },
      { key: "sweets", label: "Меньше сладкого", description: null, kind: "numeric", direction: "decrease", unit: custom("раз в неделю"), subject: null,
        numbers: [now(), goal()], hint: NUMBERS_HINT, title: () => "Меньше сладкого" },
      OWN,
    ],
  },
});

/** A field of the step where the person can fix the reason a proposed goal is not valid yet. */
export type OnboardingIssueField = "subject" | "baseline" | "target" | "starts_at" | "due_at";
type OnboardingDraft =
  | (Pick<CreateNumericGoalInput, "kind" | "title" | "direction" | "unit" | "unit_label" | "baseline" | "target" | "starts_at" | "due_at">
    & { measurement_mode: NumericGoal["measurement_mode"] })
  | Pick<Extract<CreateGoalInput, { kind: "unmeasured" }>, "kind" | "title" | "starts_at" | "due_at">;
/**
 * A goal built from the answers. `input` passes the public creation contract (and is what «Создать N целей» creates)
 * or is null with the fields to fix. `draft` is what the preview and the summary show either way.
 */
export type OnboardingProposal = {
  key: string;
  domainKey: DomainKey;
  /** From a template, from «Свой вариант» or added on the summary. */
  source: "answer" | "own" | "extra";
  option: string | null;
  draft: OnboardingDraft;
  input: CreateGoalInput | null;
  issues: readonly OnboardingIssueField[];
};

/** «3 000», «21,1» → «3000», «21.1». Spaces of a thousands separator are dropped; the rest is checked by the contract. */
export function onboardingDecimal(value: string): string {
  return value.replace(/[\s  ]/g, "").replace(",", ".");
}

export function findOnboardingOption(domainKey: DomainKey, option: string): OnboardingOption | null {
  return ONBOARDING_QUESTIONS[domainKey].options.find((candidate) => candidate.key === option) ?? null;
}

function unitOf(spec: OnboardingUnitSpec, choice: OnboardingChoice): Pick<CreateNumericGoalInput, "unit" | "unit_label"> {
  if (spec.kind === "fixed") return { unit: spec.unit, unit_label: spec.unit_label };
  if (spec.kind === "level") return { unit: "custom", unit_label: LANGUAGE_LEVEL_UNIT_LABEL };
  return { unit: choice.currency, unit_label: null };
}

const ISSUE_PATHS: Readonly<Record<string, OnboardingIssueField>> = {
  title: "subject", description: "subject", baseline: "baseline", target: "target", starts_at: "starts_at", due_at: "due_at",
};

function proposalOf(domainKey: DomainKey, choice: OnboardingChoice): OnboardingProposal | null {
  const option = findOnboardingOption(domainKey, choice.option);
  if (!option) return null;
  const issues = new Set<OnboardingIssueField>();
  const subject = option.subject ? choice.subject.trim() : "";
  if (option.subject && ((option.subject.required && !subject) || subject.length > option.subject.maxLength)) issues.add("subject");
  let draft: OnboardingDraft;
  let description: string | null = null;
  if (option.kind === "numeric") {
    const baseline = onboardingDecimal(choice.baseline);
    const target = option.fixedTarget ?? onboardingDecimal(choice.target);
    if (option.unit.kind === "level") {
      if (!/^[1-6]$/.test(baseline)) issues.add("baseline");
      if (!/^[1-6]$/.test(target)) issues.add("target");
    }
    draft = {
      kind: "numeric", title: option.title({ subject, target: target || null }), direction: option.direction,
      measurement_mode: option.measurementMode ?? "current_value", ...unitOf(option.unit, choice),
      baseline, target, starts_at: null, due_at: choice.due_at,
    };
  } else {
    draft = {
      kind: "unmeasured", title: option.title({ subject, target: null }),
      starts_at: option.dates === "range" ? choice.starts_at : null, due_at: option.dates ? choice.due_at : null,
    };
    if (option.describeSubject) description = subject || null;
  }
  // Parse the appropriate branch to retain validation paths for the editable fields.
  const schema = draft.kind === "numeric" ? createNumericGoalInputSchema : createUnmeasuredGoalInputSchema;
  const parsed = schema.safeParse({ domain_key: domainKey, ...draft, description });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = ISSUE_PATHS[String(issue.path[0])] ?? "subject";
      issues.add(field === "target" && option.kind === "numeric" && option.fixedTarget !== undefined ? "baseline" : field);
    }
  }
  const source = option.key === "own" ? "own" : "answer";
  return { key: `${domainKey}.${option.key}`, domainKey, source, option: option.key, draft,
    input: parsed.success && issues.size === 0 ? parsed.data : null, issues: [...issues] };
}

/**
 * Goals proposed by the answers (`buildOnboardingGoals`): one per answered option of each chosen sphere in registry order,
 * then the goals added on the summary. Skipped questions and spheres that were not chosen give none. Nothing is stored here.
 */
export function buildOnboardingGoals(answers: OnboardingAnswers): OnboardingProposal[] {
  const proposals: OnboardingProposal[] = [];
  for (const domainKey of DOMAIN_KEYS) {
    const sphere = answers.spheres[domainKey];
    if (!answers.domains.includes(domainKey) || !sphere || sphere.skipped) continue;
    proposals.push(...buildOnboardingSphereGoals(domainKey, sphere.choices));
  }
  answers.extra.forEach((input, index) => {
    proposals.push({ key: `extra.${index}`, domainKey: input.domain_key, source: "extra", option: null,
      draft: input.kind === "numeric" ? { ...input, measurement_mode: input.measurement_mode ?? "current_value" } : input,
      input, issues: [] });
  });
  return proposals;
}

/** Shared by the onboarding draft, the new goal wizard and the batch command. */
export function buildOnboardingSphereGoals(domainKey: DomainKey, choices: readonly OnboardingChoice[]): OnboardingProposal[] {
  const allowed: readonly string[] = ONBOARDING_OPTIONS[domainKey];
  return choices.slice(0, ONBOARDING_CHOICE_LIMITS[domainKey]).flatMap((choice) => {
    if (!allowed.includes(choice.option)) return [];
    const proposal = proposalOf(domainKey, choice);
    return proposal ? [proposal] : [];
  });
}

/** Proposals ticked on the summary: valid ones the person did not untick. */
export function selectedOnboardingGoals(answers: OnboardingAnswers, proposals = buildOnboardingGoals(answers)): OnboardingProposal[] {
  return proposals.filter((proposal) => proposal.input !== null && !answers.unchecked.includes(proposal.key));
}

/** An empty draft for the first visit (and a draft of another catalog version). */
export function emptyOnboardingAnswers(): OnboardingAnswers {
  return { step: "domains", domains: [], spheres: {}, extra: [], unchecked: [] };
}

/** A fresh choice of an option, with prefilled numbers where the template supplies them. */
export function newOnboardingChoice(domainKey: DomainKey, optionKey: string): OnboardingChoice {
  const option = findOnboardingOption(domainKey, optionKey);
  const initial = (field: "baseline" | "target") => option?.kind === "numeric" ? option.numbers.find((number) => number.field === field)?.initial ?? "" : "";
  return { option: optionKey, subject: "", currency: "NOK", baseline: initial("baseline"), target: initial("target"), starts_at: null, due_at: null };
}
