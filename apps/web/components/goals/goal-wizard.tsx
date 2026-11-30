"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { cn } from "cn";
import { GOAL_BATCH_MAX, goalBatchResultSchema } from "@lifeos/contracts";
import type { CreateGoalInput, DomainKey, OnboardingSphereAnswer, UserPreferences } from "@lifeos/contracts";
import { buildOnboardingSphereGoals, findOnboardingOption, ONBOARDING_QUESTIONS } from "@lifeos/domain/onboarding";
import { plural } from "../../lib/dashboard-presentation.ts";
import { adjacentGoalWizardStep, goalWizardSteps } from "../../lib/goal-wizard.ts";
import type { GoalWizardStep } from "../../lib/goal-wizard.ts";
import { GOAL_FORMS } from "../../lib/onboarding-presentation.ts";
import { FormAlert } from "../auth/form-parts.tsx";
import { ChoiceEditor } from "../onboarding/choice-editor.tsx";
import { Cap, OptionCard } from "../onboarding/controls.tsx";
import { ProposalPreview } from "../onboarding/preview-panel.tsx";
import { EMPTY_SPHERE, QuestionStep } from "../onboarding/question-step.tsx";
import { DomainIcon } from "../ui/domain-icon.tsx";
import { ModalDialog, trapTab } from "../ui/modal-dialog.tsx";
import { StatusChip } from "../ui/status-chip.tsx";
import { CloseButton, MutationError, useGoalMutation } from "./shared.tsx";
import type { DomainChoice } from "./shared.tsx";

const STEP_LABELS = { sphere: "Сфера", question: "Вопрос", details: "Уточнения", review: "Проверка" };
const ghost = "action-link-secondary action-compact bg-transparent text-muted-foreground hover:text-foreground disabled:opacity-50";
const headingClass = "text-[22px] leading-7 font-bold tracking-[-0.01em] focus:outline-none sm:text-xl sm:leading-[26px]";

export function GoalWizard({ domains, preferences, preset, modal, close, addToOnboarding, capacity = GOAL_BATCH_MAX }: {
  domains: DomainChoice[]; preferences: UserPreferences; preset?: DomainKey; modal: boolean; close(): void;
  addToOnboarding?(goals: CreateGoalInput[]): void; capacity?: number;
}) {
  const router = useRouter();
  const mutation = useGoalMutation();
  const id = useId();
  const titleId = `${id}-title`;
  const stepId = `${id}-step`;
  const visibleSteps = goalWizardSteps(preset);
  const [step, setStep] = useState<GoalWizardStep>(() => visibleSteps[0]!);
  const [domainKey, setDomainKey] = useState<DomainKey | null>(preset ?? null);
  const [answers, setAnswers] = useState<Partial<Record<DomainKey, OnboardingSphereAnswer>>>({});
  const [active, setActive] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [saved, setSaved] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const stepContent = useRef<HTMLDivElement>(null);
  const current = visibleSteps.indexOf(step);
  const sphere = (domainKey && answers[domainKey]) || EMPTY_SPHERE;
  const domain = domains.find((item) => item.key === domainKey);
  const proposals = domainKey ? buildOnboardingSphereGoals(domainKey, sphere.choices) : [];
  const busy = mutation.pending || saved;
  const locked = busy || mutation.uncertain;

  useEffect(() => {
    if (stepContent.current) stepContent.current.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  function move(offset: -1 | 1) {
    setChecked(false);
    setStep(adjacentGoalWizardStep(step, offset, preset));
  }
  function next() {
    if (step === "sphere" && !domain) { setChecked(true); return; }
    if (step === "question" && !sphere.choices.length) { setChecked(true); return; }
    if (step === "details" && proposals.some(({ input }) => !input)) {
      setChecked(true);
      requestAnimationFrame(() => stepContent.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    move(1);
  }
  function commit() {
    if (busy || !domainKey || proposals.length === 0) return;
    const goals = proposals.flatMap(({ input }) => input ? [input] : []);
    if (goals.length !== proposals.length || goals.length > capacity) return;
    if (addToOnboarding) { addToOnboarding(goals); return; }
    void mutation.save({ url: "/api/v1/goals/batch", method: "POST", body: { domain_key: domainKey, choices: sphere.choices } }, goalBatchResultSchema, ({ goal_ids }) => {
      setSaved(true);
      if (goal_ids.length === 1) router.replace(`/goals/${goal_ids[0]}`);
      else window.location.replace(`/goals?domain_key=${domainKey}`);
    });
  }
  function cancel() {
    if (!locked) close();
  }

  const limit = domainKey && Math.min(ONBOARDING_QUESTIONS[domainKey].limit, capacity);
  const count = step === "question" && limit && limit > 1 ? `Выбрано ${sphere.choices.length} из ${limit}` : null;
  const createLabel = proposals.length > 1 ? `Создать ${proposals.length} ${plural(proposals.length, GOAL_FORMS)}` : "Создать цель";
  const nextLabel = step !== "review" ? "Далее" : saved ? "Открываем…" : mutation.pending ? "Сохраняем…" : mutation.uncertain ? "Повторить создание"
    : addToOnboarding ? "Добавить в список" : createLabel;
  const content = <>
    <header className="flex shrink-0 items-center gap-2 border-b px-4 py-2 max-sm:[&>button]:order-first sm:border-0 sm:px-6 sm:pt-5 sm:pb-0">
      <h1 id={titleId} className="text-base font-bold">Новая цель</h1>
      {preset && domain && <StatusChip tone="outline">{domain.label}</StatusChip>}
      <p className="ml-auto text-xs text-muted-foreground sm:hidden">Шаг {current + 1} из {visibleSteps.length}</p>
      <div className="hidden flex-1 sm:block" />
      <CloseButton onClick={cancel} disabled={locked} />
    </header>
    <div ref={stepContent} aria-busy={busy} className="grid min-h-0 min-w-0 content-start gap-3.5 overflow-y-auto px-4 py-4 max-sm:flex-1 sm:px-6">
      <nav aria-label="Шаги создания цели" className="grid min-w-0 gap-1.5">
        <p className="hidden text-xs sm:block"><strong>Шаг {current + 1} из {visibleSteps.length}</strong> <span className="text-muted-foreground">· {STEP_LABELS[step]}</span></p>
        <ol className="flex gap-1">
          {visibleSteps.map((item, index) => <li key={item} aria-current={item === step ? "step" : undefined}
            className={cn("flex min-w-0 flex-1 flex-col gap-1 text-[11px] leading-4", index === current ? "font-semibold" : "text-muted-foreground")}>
            <i aria-hidden="true" className={cn("h-1 rounded-full", index === current ? "bg-primary" : index < current ? "bg-primary/75" : "bg-surface-3")} />
            <span className="max-sm:sr-only">{STEP_LABELS[item]}{index < current && <Check aria-hidden="true" className="ml-1 inline size-3" />}</span>
          </li>)}
        </ol>
      </nav>
      <MutationError error={mutation.error} uncertain={mutation.uncertain} />
      {step === "sphere" && <fieldset className="grid min-w-0 gap-3.5">
        <legend className="pb-3.5"><h2 ref={heading} id={stepId} tabIndex={-1} className={headingClass}>Для какой сферы цель?</h2></legend>
        {checked && !domain && <FormAlert tone="error">Выберите сферу.</FormAlert>}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {domains.map(({ key, label }) => <OptionCard key={key} type="radio" name={`${id}-domain`} value={key} checked={domainKey === key}
            onChange={() => { setDomainKey(key); setChecked(false); }} label={label} description={ONBOARDING_QUESTIONS[key].summary}
            icon={<DomainIcon domain={key} size="sm" />} compact className="items-start p-3" />)}
        </div>
      </fieldset>}
      {step === "question" && domain && <QuestionStep domainKey={domain.key} label={domain.label} sphere={sphere} missingChoice={checked && sphere.choices.length === 0}
        selectionOnly selectionLimit={capacity} timeZone={preferences.timezone} preferences={preferences} headingRef={heading} headingId={stepId}
        onChange={(value) => { setAnswers((draft) => ({ ...draft, [domain.key]: value })); setChecked(false); }} />}
      {step === "details" && domain && <>
        <h2 ref={heading} id={stepId} tabIndex={-1} className="sr-only focus:outline-none">Уточнения</h2>
        {sphere.choices.map((choice) => <div key={choice.option} className="min-w-0" onFocusCapture={() => setActive(choice.option)}>
          <ChoiceEditor domainKey={domain.key} choice={choice} proposal={proposals.find(({ option }) => option === choice.option)}
            subtitle={findOnboardingOption(domain.key, choice.option)?.label} showIssues={checked} timeZone={preferences.timezone}
            highlighted={choice.option === (active ?? sphere.choices.at(-1)?.option)}
            onChange={(value) => setAnswers((draft) => ({ ...draft, [domain.key]: { ...sphere, choices: sphere.choices.map((item) => item.option === value.option ? value : item) } }))} />
        </div>)}
      </>}
      {step === "review" && <>
        <h2 ref={heading} id={stepId} tabIndex={-1} className="focus:outline-none"><Cap>Что получится{proposals.length > 1 ? ` · ${proposals.length} ${plural(proposals.length, GOAL_FORMS)}` : ""}</Cap></h2>
        {proposals.map((proposal) => <ProposalPreview key={proposal.key} proposal={proposal} preferences={preferences} />)}
        {proposals.length > 1 && !addToOnboarding && <p className="rounded-xl border bg-surface-2 px-3 py-2.5 text-xs leading-5 text-muted-foreground">Все цели сохранятся вместе.</p>}
      </>}
      {count && <p className="text-xs text-muted-foreground sm:hidden" aria-live="polite">{count}</p>}
    </div>
    <footer className="flex shrink-0 items-center gap-2 border-t px-4 pt-3 pb-[max(22px,env(safe-area-inset-bottom))] sm:border-0 sm:px-6 sm:pt-0 sm:pb-5">
      {current > 0 && <button type="button" onClick={() => move(-1)} disabled={locked} className={ghost}><ArrowLeft aria-hidden="true" className="size-4" />Назад</button>}
      <p className="ml-auto hidden text-xs text-muted-foreground sm:block" aria-live="polite">{count}</p>
      <button type="button" onClick={cancel} disabled={locked} className={cn(ghost, "max-sm:hidden sm:ml-auto")}>Отмена</button>
      <button type="button" data-testid="goal-wizard-next" onClick={step === "review" ? commit : next} disabled={busy}
        className="action-link action-compact ml-auto flex-1 disabled:opacity-50 sm:ml-0 sm:flex-none">
        {nextLabel}{step !== "review" && <ArrowRight aria-hidden="true" className="size-4" />}
      </button>
    </footer>
  </>;

  if (modal) return <ModalDialog labelledBy={titleId} busy={locked} onClose={cancel} data-testid="goal-wizard"
    className="fixed inset-0 m-0 size-full max-h-none max-w-none flex-col overflow-hidden rounded-none border-0 open:flex max-sm:bg-background sm:inset-x-0 sm:inset-y-auto sm:top-16 sm:mx-auto sm:h-auto sm:max-h-[calc(100dvh-6rem)] sm:w-[calc(100%-2rem)] sm:max-w-[640px] sm:rounded-[20px] sm:border">
    {content}
  </ModalDialog>;
  return <section aria-labelledby={titleId} data-testid="goal-wizard" onKeyDown={(event) => {
    if (event.key === "Escape") cancel();
    if (window.matchMedia("(width < 640px)").matches) trapTab(event);
  }} className="mx-auto flex w-full max-w-[640px] flex-col overflow-hidden bg-card max-sm:fixed max-sm:inset-0 max-sm:z-50 max-sm:bg-background sm:rounded-[20px] sm:border">
    {content}
  </section>;
}
