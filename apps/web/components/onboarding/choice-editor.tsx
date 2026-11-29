"use client";

import { cn } from "cn";
import { GOAL_CURRENCY_UNITS } from "@lifeos/contracts";
import type { DomainKey, OnboardingChoice } from "@lifeos/contracts";
import { findOnboardingOption } from "@lifeos/domain/onboarding";
import type { OnboardingIssueField, OnboardingProposal } from "@lifeos/domain/onboarding";
import { issueMessage, proposalCounting } from "../../lib/onboarding-presentation.ts";
import { SegmentedChoice } from "../ui/segmented-choice.tsx";
import { DateField, fieldId, LevelGrid, NumberField, TextField, TickBox } from "./controls.tsx";

const CURRENCIES = GOAL_CURRENCY_UNITS.map((value) => ({ value, label: value }));

/** The selected template's fields, shared by the question and the summary dialog. */
export function ChoiceEditor({ domainKey, choice, proposal, showIssues, timeZone, onChange, highlighted = false, subtitle, narrow = false, className }: {
  domainKey: DomainKey; choice: OnboardingChoice; proposal: OnboardingProposal | undefined; showIssues: boolean; timeZone: string;
  onChange(choice: OnboardingChoice): void; highlighted?: boolean; subtitle?: string; narrow?: boolean; className?: string;
}) {
  const option = findOnboardingOption(domainKey, choice.option);
  if (!option) return null;
  const error = (field: OnboardingIssueField) => showIssues && proposal?.issues.includes(field) ? issueMessage(field, proposal) : undefined;
  const id = (part: string) => fieldId(domainKey, choice.option, part);
  const set = (changes: Partial<OnboardingChoice>) => onChange({ ...choice, ...changes });
  const date = (field: "starts_at" | "due_at", label?: string) => <DateField id={id(field)} label={label} value={choice[field]}
    start={field === "starts_at"} timeZone={timeZone} error={error(field)} onChange={(value) => set({ [field]: value })} />;
  const card = cn("grid min-w-0 gap-3.5 rounded-2xl border bg-surface-2 px-4 py-4 sm:px-[18px]", highlighted && "border-primary bg-primary/6", className);
  const own = option.key === "own";
  const text = option.subject && <TextField id={id("subject")}
    label={<>{option.subject.label}{!option.subject.required && <span className="font-normal text-text-3"> · необязательно</span>}</>}
    labelClassName={own ? "sr-only" : undefined} multiline={option.subject.multiline} maxLength={option.subject.maxLength}
    value={choice.subject} placeholder={option.subject.placeholder || undefined} error={error("subject")} onChange={(subject) => set({ subject })} />;
  const hint = option.hint && <p className="text-xs leading-5 text-muted-foreground">{option.hint}</p>;
  const testId = `onboarding-editor-${domainKey}-${choice.option}`;

  if (option.kind === "unmeasured") {
    const inlineDeadline = option.dates === "deadline" && !option.subject?.multiline;
    return <div className={card} data-testid={testId}>
      <h2 className="text-sm leading-5 font-bold">{own ? "Свой вариант" : subtitle ?? "Уточните"}</h2>
      {inlineDeadline ? <div className="grid gap-2.5 sm:grid-cols-[1.6fr_1fr]">
        {text}
        {date("due_at")}
      </div> : text}
      {own && <div className="flex items-start justify-between gap-2">
        {hint}
        <span className="shrink-0 text-xs leading-5 text-muted-foreground tabular-nums">{choice.subject.length} / {option.subject?.maxLength}</span>
      </div>}
      {option.dates === "range" && <div className="grid grid-cols-2 gap-2.5">
        {date("starts_at", "Дата начала")}
        {date("due_at", "Дата окончания")}
      </div>}
      {option.dates === "deadline" && !inlineDeadline && <div className="sm:max-w-64">{date("due_at")}</div>}
      {!own && hint}
    </div>;
  }

  if (option.unit.kind === "level") {
    return <div className={card} data-testid={testId}>
      <h2 className="text-sm leading-5 font-bold">Уточните уровень</h2>
      {text}
      <LevelGrid current name={id("baseline")} legend="Ваш уровень сейчас" value={choice.baseline} hint={option.hint ?? undefined} error={error("baseline")} onChange={(baseline) => set({ baseline })} />
      <LevelGrid name={id("target")} legend="Хочу достичь" value={choice.target} error={error("target")} onChange={(target) => set({ target })} />
      <div className="sm:max-w-64">{date("due_at", "К какому сроку")}</div>
    </div>;
  }

  const [first, second] = option.numbers;
  const currency = option.unit.kind === "currency";
  const financeCard = currency && !!subtitle;
  const number = ({ field, label }: (typeof option.numbers)[number]) => <NumberField id={id(field)} label={label} value={choice[field]}
    error={error(field)} onChange={(value) => set({ [field]: value })} />;
  return <div className={card} data-testid={testId}>
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
      {financeCard && <span className="hidden sm:inline-flex"><TickBox on /></span>}
      <h2 className="text-sm leading-5 font-bold">{financeCard ? subtitle : <>Уточните цифры{subtitle && <span className="font-normal text-muted-foreground"> · {subtitle}</span>}</>}</h2>
      {financeCard && proposal && <p className="hidden text-xs leading-5 text-muted-foreground first-letter:lowercase sm:ml-auto sm:block">{proposalCounting(proposal.draft)}</p>}
    </div>
    {text}
    <div className={cn("grid grid-cols-2 items-start gap-2.5", !narrow && (currency ? "sm:grid-cols-[1.1fr_0.9fr_1fr_1fr]" : "sm:grid-cols-3"))}>
      {number(first)}
      {currency && <SegmentedChoice name={id("currency")} legend="Валюта" options={CURRENCIES} defaultValue={choice.currency}
        onValueChange={(value) => set({ currency: value as OnboardingChoice["currency"] })} />}
      {second && number(second)}
      <div className={cn(!currency && "col-span-2", !currency && !narrow && "sm:col-span-1")}>{date("due_at")}</div>
    </div>
    {hint}
  </div>;
}
