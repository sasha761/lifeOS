"use client";

import type { Ref } from "react";
import { cn } from "cn";
import { Check } from "lucide-react";
import type { DomainKey, OnboardingChoice, OnboardingSphereAnswer, UserPreferences } from "@lifeos/contracts";
import { findOnboardingOption, newOnboardingChoice, ONBOARDING_QUESTIONS } from "@lifeos/domain/onboarding";
import type { OnboardingProposal } from "@lifeos/domain/onboarding";
import { issueMessage, proposalCounting, proposalRange } from "../../lib/onboarding-presentation.ts";
import { FormAlert } from "../auth/form-parts.tsx";
import { ChoiceEditor } from "./choice-editor.tsx";
import { OptionCard, SphereEyebrow, TickBox } from "./controls.tsx";

export const EMPTY_SPHERE: OnboardingSphereAnswer = Object.freeze({ skipped: false, choices: [] }) as OnboardingSphereAnswer;
const MOBILE_FINANCE_LABELS: Readonly<Partial<Record<string, string>>> = {
  emergency_fund: "Подушка безопасности",
  big_purchase: "Крупная покупка",
  debt: "Закрыть долг",
  invest: "Инвестиции",
  spend_less: "Тратить меньше",
};

/**
 * One question of a chosen sphere. Finance shows all chosen editors at once (mockups 38, 45);
 * Health keeps the active editor and compact rows for the other choices.
 */
export function QuestionStep({ domainKey, label, sphere, proposals = [], showIssues = false, missingChoice, timeZone, preferences, active = null, onActiveChange, onChange, headingRef, headingId, selectionOnly = false, selectionLimit }: {
  domainKey: DomainKey; label: string; sphere: OnboardingSphereAnswer; proposals?: OnboardingProposal[]; showIssues?: boolean; missingChoice: boolean;
  timeZone: string; preferences: UserPreferences; active?: string | null; onActiveChange?(option: string | null): void;
  onChange(sphere: OnboardingSphereAnswer): void; headingRef: Ref<HTMLHeadingElement>; headingId: string;
  selectionOnly?: boolean; selectionLimit?: number;
}) {
  const question = ONBOARDING_QUESTIONS[domainKey];
  const multiple = question.limit > 1;
  const finance = domainKey === "finance";
  const limit = Math.min(question.limit, selectionLimit ?? question.limit);
  const compactFinance = finance && !selectionOnly;
  const Heading = selectionOnly ? "h2" : "h1";
  const chosen = sphere.choices.map((choice) => choice.option);
  const proposalOf = (option: string) => proposals.find((proposal) => proposal.key === `${domainKey}.${option}`);
  const replace = (option: string, next: OnboardingChoice) => onChange({ ...sphere, choices: sphere.choices.map((choice) => choice.option === option ? next : choice) });
  function toggle(option: string, checked: boolean) {
    if (!multiple) {
      if (!chosen.includes(option)) onChange({ skipped: false, choices: [newOnboardingChoice(domainKey, option)] });
      return;
    }
    if (checked) {
      if (chosen.includes(option) || chosen.length >= limit) return;
      onChange({ skipped: false, choices: [...sphere.choices, newOnboardingChoice(domainKey, option)] });
      onActiveChange?.(option);
    } else {
      const rest = sphere.choices.filter((choice) => choice.option !== option);
      onChange({ ...sphere, choices: rest });
      if (active === option) onActiveChange?.(rest.at(-1)?.option ?? null);
    }
  }
  const expanded = multiple ? (chosen.includes(active ?? "") ? active : chosen.at(-1) ?? null) : chosen[0] ?? null;
  const grid = compactFinance ? "flex flex-wrap gap-2 sm:grid sm:grid-cols-2 sm:gap-2.5"
    : question.layout === "chips" ? "flex flex-wrap gap-2"
      : question.layout === "tiles" ? "grid grid-cols-2 gap-2.5 lg:grid-cols-3" : "grid gap-2.5 sm:grid-cols-2";

  return <div className="grid min-w-0 gap-3.5 md:gap-[18px]">
    <fieldset className="grid min-w-0 gap-3.5 md:gap-[18px]" aria-describedby={`${headingId}-lead`}>
      <legend className="grid w-full gap-1.5 pb-1.5">
        <SphereEyebrow domainKey={domainKey} label={label} />
        <Heading ref={headingRef} id={headingId} tabIndex={-1} className={cn("text-[22px] leading-7 font-bold tracking-[-0.01em] focus:outline-none", selectionOnly ? "sm:text-xl sm:leading-[26px]" : "md:text-[26px] md:leading-8")}>{question.question}</Heading>
      </legend>
      {/* The rendered legend is outside the grid flow: the lead follows it with the 6px of the mockup (`.col.gap6`). */}
      <p id={`${headingId}-lead`} className={cn("text-sm leading-5 text-muted-foreground", compactFinance && "max-sm:order-1 max-sm:text-xs")}>
        <span className={compactFinance ? "max-sm:hidden" : undefined}>{limit < question.limit ? `Можно выбрать не больше ${limit}.` : question.lead}</span>
        {compactFinance && <span className="sm:hidden">До трёх вариантов, каждый станет отдельной целью.</span>}
      </p>
      {missingChoice && <FormAlert tone="error">{selectionOnly ? "Выберите хотя бы один вариант." : "Выберите вариант или нажмите «Пропустить вопрос»."}</FormAlert>}
      <div className={grid} data-testid="onboarding-options">
        {question.options.map((option) => {
          const checked = chosen.includes(option.key);
          const own = option.key === "own";
          const label = own ? <><span aria-hidden="true">✎ </span>{option.label}</> : option.label;
          const shortLabel = own ? label : MOBILE_FINANCE_LABELS[option.key] ?? option.label;
          return <OptionCard key={option.key} type={multiple ? "checkbox" : "radio"} name={`onb-${domainKey}-option`} value={option.key} checked={checked}
            disabled={multiple && !checked && chosen.length >= limit} onChange={(value) => toggle(option.key, value)}
            label={compactFinance ? <>
              <span className="max-sm:hidden">{label}</span>
              <span className="inline-flex items-center gap-1 sm:hidden">{checked && <Check aria-hidden="true" className="size-3.5 shrink-0" />}{shortLabel}</span>
            </> : label} description={question.layout === "cards" ? option.description : null} compactOnMobile={compactFinance}
            dashed={own || option.key === "other"} compact={question.layout === "chips"}
            className={selectionOnly && question.layout === "cards" ? "items-center max-sm:px-3.5 max-sm:py-2.5 max-sm:text-[13px]" : undefined} />;
        })}
      </div>
    </fieldset>
    {!selectionOnly && sphere.choices.map((choice) => {
      const proposal = proposalOf(choice.option);
      if (finance || choice.option === expanded) {
        const option = findOnboardingOption(domainKey, choice.option);
        return <div key={choice.option} className="min-w-0" onFocusCapture={finance ? () => onActiveChange?.(choice.option) : undefined}>
          <ChoiceEditor domainKey={domainKey} choice={choice} proposal={proposal} showIssues={showIssues} timeZone={timeZone}
            highlighted={finance ? choice.option === expanded : multiple && option?.key === "own"}
            subtitle={multiple && option?.key !== "own" ? option?.label : undefined} onChange={(next) => replace(choice.option, next)} />
        </div>;
      }
      return <CollapsedChoice key={choice.option} domainKey={domainKey} choice={choice} proposal={proposal} invalid={showIssues && !!proposal?.issues.length}
        preferences={preferences} onEdit={() => onActiveChange?.(choice.option)} />;
    })}
  </div>;
}

/** «✓ Регулярные тренировки · 0 → 3 тренировок в неделю · Изменить» (mockup 26). */
function CollapsedChoice({ domainKey, choice, proposal, invalid, preferences, onEdit }: { domainKey: DomainKey; choice: OnboardingChoice; proposal: OnboardingProposal | undefined; invalid: boolean; preferences: UserPreferences; onEdit(): void }) {
  const option = findOnboardingOption(domainKey, choice.option);
  const title = option?.key === "own" ? choice.subject.trim() || "Свой вариант" : option?.label ?? choice.option;
  return <div className={cn("flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 rounded-xl border bg-surface-2 px-4 py-3", invalid && "border-destructive")}>
    <TickBox on />
    <span className="min-w-0 text-sm leading-5 font-semibold wrap-anywhere">{title}</span>
    {proposal && <span className="text-xs leading-5 text-muted-foreground tabular-nums">· {proposal.draft.kind === "numeric"
      ? proposalRange(proposal.draft, preferences.locale) : proposalCounting(proposal.draft)}</span>}
    {invalid && proposal?.issues[0] && <span className="text-xs leading-5 text-destructive">{issueMessage(proposal.issues[0], proposal)}</span>}
    <button type="button" onClick={onEdit} aria-label={`Изменить: ${title}`} className="ml-auto rounded-md text-xs leading-5 font-medium text-primary hover:underline">Изменить</button>
  </div>;
}
