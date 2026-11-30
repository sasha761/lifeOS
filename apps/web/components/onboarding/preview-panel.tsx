"use client";

import { cn } from "cn";
import { GOAL_PHASE_LABELS } from "@lifeos/contracts";
import type { DomainKey, UserPreferences } from "@lifeos/contracts";
import type { OnboardingProposal } from "@lifeos/domain/onboarding";
import { plural } from "../../lib/dashboard-presentation.ts";
import { GOAL_FORMS, proposalCounting, proposalDeadline, proposalRange } from "../../lib/onboarding-presentation.ts";
import { formatDate } from "../../lib/user-preferences.ts";
import { GoalStatusChip } from "../goals/shared.tsx";
import { StatusChip } from "../ui/status-chip.tsx";
import { DomainIcon } from "../ui/domain-icon.tsx";
import { Cap, KeyValue, TickBox } from "./controls.tsx";

/** One proposed goal as it will be created: title, counting mode, relevant values and dates. */
export function ProposalPreview({ proposal, preferences, openedAt, active = false, isNew = true, explain = false }: {
  proposal: OnboardingProposal; preferences: UserPreferences; openedAt?: string; active?: boolean; isNew?: boolean; explain?: boolean;
}) {
  const { draft } = proposal;
  const deadline = proposalDeadline(draft, preferences);
  const start = draft.starts_at ? formatDate(new Date(draft.starts_at), preferences) : null;
  const contribution = draft.kind === "numeric" && draft.measurement_mode === "contributions";
  const rangeLabel = contribution ? draft.direction === "decrease" ? "Долг → цель" : "Есть → нужно" : "Старт → цель";
  return <div className={cn("grid min-w-0 gap-2 rounded-[14px] border bg-background p-3.5", active && "border-primary")} data-testid="onboarding-preview-goal">
    <div className="flex min-w-0 items-center gap-2.5"><DomainIcon domain={proposal.domainKey} size="sm" />
      <p className="min-w-0 flex-1 text-sm leading-5 font-bold wrap-anywhere">{proposal.draft.title || "Без названия"}</p>
      {isNew && <StatusChip tone="primary">новая цель</StatusChip>}</div>
    <dl className="grid gap-2">
      <KeyValue label="Как считать">{proposalCounting(draft)}</KeyValue>
      {draft.kind === "numeric" && <KeyValue label={rangeLabel}>{proposalRange(draft, preferences.locale)}</KeyValue>}
      {start && <KeyValue label="Начало">{start}</KeyValue>}
      {deadline && <KeyValue label={start || proposal.option === "course" ? "Окончание" : "Срок"}>{deadline}</KeyValue>}
    </dl>
    {explain && (draft.kind === "unmeasured"
      ? <div className="flex flex-wrap items-center gap-1.5 text-[11px] leading-4 text-muted-foreground">
        <GoalStatusChip goal={{ status: "active", phase: draft.starts_at && openedAt && draft.starts_at > openedAt ? "planned" : "in_progress" }} />
        <span>→ «{GOAL_PHASE_LABELS.achieved}», когда отметите</span>
      </div>
      : !contribution && <p className="text-[11px] leading-4 text-muted-foreground">Прогресс появится после первого измерения. До него на карточке будет «Недостаточно данных».</p>)}
  </div>;
}

/**
 * «Что получится» on a sphere question (mockups 38 and 39): the goals update as the person types, with
 * either the note of the question or what is already answered.
 */
export function QuestionPreview({ proposals, active, note, preferences, openedAt, answered, remaining }: {
  proposals: OnboardingProposal[]; active: string | null; note: string | null; preferences: UserPreferences; openedAt: string;
  answered: { label: string; value: string }[]; remaining: string[];
}) {
  return <aside aria-label="Что получится" className="grid min-w-0 content-start gap-3.5 rounded-2xl border bg-card px-5 py-[18px]" data-testid="onboarding-preview">
    <Cap>Что получится{proposals.length > 1 ? ` · ${proposals.length} ${plural(proposals.length, GOAL_FORMS)}` : ""}</Cap>
    <div aria-live="polite" className="grid gap-3.5">
      {proposals.length === 0
        ? <p className="rounded-[14px] border border-dashed px-3.5 py-3 text-xs leading-5 text-muted-foreground">Выберите вариант, чтобы увидеть будущую цель.</p>
        : proposals.map((proposal) => <ProposalPreview key={proposal.key} proposal={proposal} preferences={preferences} openedAt={openedAt} active={proposals.length > 1 && proposal.option === active}
          isNew={proposals.length === 1 || proposal.domainKey === "finance"} explain={proposals.length === 1} />)}
    </div>
    {proposals.some(({ draft }) => draft.kind === "numeric" && draft.measurement_mode === "contributions") &&
      <p className="text-[11px] leading-4 text-muted-foreground">Прогресс появится после первого платежа или пополнения. До него на карточке будет «Недостаточно данных».</p>}
    {note
      ? <p className="rounded-[10px] border bg-surface-2 px-3 py-2.5 text-xs leading-5 text-foreground/85">{note}</p>
      : <>
        <div aria-hidden="true" className="h-px bg-border" />
        <Cap>Уже есть в ответах</Cap>
        <ul className="grid gap-2.5 text-xs leading-5">
          {answered.map((item) => <li key={item.label} className="flex items-center gap-2.5"><TickBox on /><span className="min-w-0 flex-1">{item.label}</span><span className="text-muted-foreground tabular-nums">{item.value}</span></li>)}
          {remaining.length > 0 && <li className="flex items-center gap-2.5 text-muted-foreground"><TickBox on={false} /><span className="min-w-0 flex-1">{remaining.join(", ")}</span><span>далее</span></li>}
        </ul>
      </>}
  </aside>;
}

export type SphereLabels = Record<DomainKey, string>;
