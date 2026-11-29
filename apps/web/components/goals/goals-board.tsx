"use client";

import Link from "next/link";
import { useId, useRef, useState, useSyncExternalStore } from "react";
import type { DragEvent, ReactElement, ReactNode } from "react";
import { ChevronRight, CircleCheck, Trash2 } from "lucide-react";
import { GOAL_PHASE_LABELS, goalDetailsSchema } from "@lifeos/contracts";
import type { DomainKey, GoalDetails, UserPreferences } from "@lifeos/contracts";
import { domainPresentation } from "../../lib/domain-presentation.ts";
import { formatGoalPercent, formatGoalValue, formatProgressAmount, remainingToTarget } from "../../lib/goal-presentation.ts";
import { canMoveGoal, GOAL_COLUMNS, goalColumn, goalPhaseCommand, groupGoalsByColumn } from "../../lib/goals-view.ts";
import type { GoalColumn } from "../../lib/goals-view.ts";
import { formatDate } from "../../lib/user-preferences.ts";
import { Card } from "../ui/card.tsx";
import { ProgressBar } from "../ui/progress-bar.tsx";
import { StatusChip } from "../ui/status-chip.tsx";
import { ToneDot } from "../ui/tone-dot.tsx";
import { ArchiveGoalDialog } from "./goal-detail.tsx";
import { ExampleChip, MutationError, useGoalMutation } from "./shared.tsx";

const COLUMNS = {
  planned: { label: "Запланированы", tone: "gray", preview: 1, hint: null },
  in_progress: { label: "В процессе", tone: "amber", preview: 2, hint: null },
  paused: { label: "На паузе", tone: "blue", preview: 0, hint: null },
  achieved: { label: "Достигнуты", tone: "green", preview: 0, hint: "Перетащите сюда достигнутую цель" },
  archived: { label: "В архиве", tone: "gray", preview: 0, hint: "Перетащите сюда, чтобы убрать в архив" },
} as const;

const DESKTOP_DRAG = "(min-width: 1024px) and (pointer: fine)";
function subscribeToDragSupport(onChange: () => void) {
  const media = window.matchMedia(DESKTOP_DRAG);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}
const supportsDrag = () => window.matchMedia(DESKTOP_DRAG).matches;
const noDragOnServer = () => false;

type CardActions = {
  href: string; selected: boolean; draggable: boolean; onDragStart(event: DragEvent<HTMLElement>): void; onDragEnd(): void; onDelete(): void;
};

function GoalBoardCard({ value, preferences, label, actions }: {
  value: GoalDetails; preferences: UserPreferences; label: string; actions?: CardActions;
}) {
  const { goal, progress } = value;
  const column = goalColumn(goal);
  const tone = domainPresentation[goal.domain_key].tone;
  const day = (instant: string) => <time dateTime={instant}>{formatDate(new Date(instant), preferences)}</time>;
  let summary: ReactNode;
  if (column === "archived") summary = <>в архиве с {day(goal.updated_at)}</>;
  else if (column === "achieved") summary = <>отмечена {day(goal.phase_changed_at)}</>;
  else if (goal.kind === "unmeasured") summary = <>без измерений{goal.starts_at && <> · с {day(goal.starts_at)}</>}</>;
  else if (progress.current === null) summary = <>Нет данных · добавьте первое измерение</>;
  else if (column === "paused") summary = <>на паузе с {day(goal.phase_changed_at)}</>;
  else if (goal.measurement_mode === "contributions" && goal.direction === "decrease") {
    summary = `осталось ${formatGoalValue(remainingToTarget(goal, progress.current), goal, preferences.locale)}`;
  } else summary = formatProgressAmount(goal, progress, preferences.locale);
  const titleClass = `min-w-0 flex-1 text-[13px] leading-5 font-bold wrap-anywhere ${column === "archived" ? "text-muted-foreground" : ""}`;
  return <Card size="sm" data-testid={actions ? "goal-board-card" : undefined} draggable={actions?.draggable} onDragStart={actions?.onDragStart} onDragEnd={actions?.onDragEnd}
    className={`group/goal relative gap-1.5 overflow-visible px-3 py-2.5 has-[[data-goal-link]:focus-visible]:outline-2 has-[[data-goal-link]:focus-visible]:outline-offset-2 has-[[data-goal-link]:focus-visible]:outline-ring ${!actions || actions.selected ? "ring-primary" : "hover:bg-surface-2 hover:ring-border-strong"} ${actions?.draggable ? "cursor-grab" : ""}`}>
    <div className="flex min-w-0 items-start gap-1.5">
      {column === "achieved" && <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-st-green" />}
      {actions ? <><Link href={actions.href} scroll={false} draggable={false} data-goal-link={goal.id} aria-current={actions.selected || undefined}
        className={`${titleClass} after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none`}>{goal.title}</Link>
        <button type="button" draggable={false} onClick={actions.onDelete} aria-label={`Удалить цель «${goal.title}»`} title="Удалить цель"
          className="relative z-10 -my-1 -mr-1 grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-destructive/15 hover:text-destructive lg:pointer-fine:size-[26px] lg:pointer-fine:opacity-0 lg:pointer-fine:group-hover/goal:opacity-100 lg:pointer-fine:group-focus-within/goal:opacity-100"><Trash2 aria-hidden="true" className="size-[15px]" /></button>
      </> : <span className={titleClass}>{goal.title}</span>}
    </div>
    {progress.progressPercent !== null && <div className="flex items-center gap-2">
      <ProgressBar value={progress.progressPercent} tone={tone} label={`Прогресс: ${goal.title}`} className="h-1 flex-1" />
      <span className="text-[11px] font-bold tabular-nums">{formatGoalPercent(progress.progressPercent, preferences)}</span>
    </div>}
    <p className={`text-xs leading-4 text-muted-foreground wrap-anywhere tabular-nums ${progress.progressPercent === null ? "" : "max-lg:hidden"}`}>{summary}</p>
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <StatusChip tone={tone}>{label}</StatusChip>
      {goal.origin === "starter" && <ExampleChip />}
      {goal.due_at && <span className="ml-auto text-xs leading-4 text-muted-foreground tabular-nums">до {day(goal.due_at)}</span>}
    </div>
  </Card>;
}

function GoalBoardColumn({ column, count, previewCard, draggable, children, onOver, onLeave, onDrop }: {
  column: GoalColumn; count: number; previewCard: ReactElement | null; draggable: boolean; children: ReactElement[];
  onOver(event: DragEvent<HTMLElement>): void; onLeave(event: DragEvent<HTMLElement>): void; onDrop(event: DragEvent<HTMLElement>): void;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const { label, tone, preview, hint } = COLUMNS[column];
  const heading = <><ToneDot tone={tone} />{label}<span className="ml-auto font-normal text-muted-foreground tabular-nums">{count}</span></>;
  return <section data-column={column} aria-labelledby={id} onDragOver={onOver} onDragLeave={onLeave} onDrop={onDrop}
    className={`min-w-0 space-y-2.5 lg:min-h-[620px] lg:rounded-2xl lg:border lg:p-3 ${previewCard ? "lg:border-primary lg:bg-primary/8" : "lg:bg-card/55"}`}>
    <h2 id={id} className="text-[13px] leading-5 font-bold">
      <span className={`items-center gap-2.5 ${preview ? "flex" : "hidden lg:flex"}`}>{heading}</span>
      {!preview && <button type="button" aria-controls={`${id}-items`} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
        className="flex min-h-10 w-full items-center gap-2.5 rounded text-left lg:hidden">{heading}
        <ChevronRight aria-hidden="true" className={`size-3.5 text-muted-foreground ${expanded ? "rotate-90" : ""}`} /></button>}
    </h2>
    {previewCard && <>
      <div aria-hidden="true" className="pointer-events-none -rotate-2 rounded-xl shadow-dialog">{previewCard}</div>
      <p className="text-xs leading-4 text-muted-foreground">{column === "archived"
        ? "Отпустите, чтобы подтвердить архивацию."
        : `Отпустите — цель станет «${GOAL_PHASE_LABELS[column]}».`}</p>
    </>}
    <ul id={`${id}-items`} className={`grid gap-2.5 ${!expanded && !preview ? "max-lg:hidden" : ""}`}>
      {children.map((child, index) => <li key={child.key} className={`min-w-0 ${!expanded && index >= preview ? "max-lg:hidden" : ""}`}>{child}</li>)}
    </ul>
    {!expanded && preview > 0 && count > preview && <button type="button" aria-controls={`${id}-items`} aria-expanded={false} onClick={() => setExpanded(true)}
      className="min-h-10 rounded text-sm text-muted-foreground hover:text-foreground lg:hidden">Показать ещё {count - preview}</button>}
    {draggable && hint && !previewCard && <p className="hidden rounded-xl border border-dashed border-border-strong px-3 py-3 text-center text-xs leading-4 text-muted-foreground lg:block">{hint}</p>}
  </section>;
}

type Drag = { id: string; from: GoalColumn; over: GoalColumn | null };
export function GoalsBoard({ items, preferences, selected, labelOf, hrefOf, onDelete, onMoved }: {
  items: GoalDetails[]; preferences: UserPreferences; selected: string | null;
  labelOf(key: DomainKey): string; hrefOf(id: string): string; onDelete(id: string): void; onMoved(value: GoalDetails): void;
}) {
  const dragEnabled = useSyncExternalStore(subscribeToDragSupport, supportsDrag, noDragOnServer);
  const [drag, setDrag] = useState<Drag | null>(null);
  // Drag events can arrive before React commits the preview between two pointer positions.
  const activeDrag = useRef<Drag | null>(null);
  const [archiving, setArchiving] = useState<string | null>(null);
  const [lastMove, setLastMove] = useState<{ id: string; to: Exclude<GoalColumn, "archived"> } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const mutation = useGoalMutation();
  const columns = groupGoalsByColumn(items);
  const dragged = drag ? columns[drag.from].find(({ goal }) => goal.id === drag.id) : undefined;
  const dragAllowed = dragEnabled && !mutation.pending && !mutation.uncertain;

  function showDrag(current: Drag | null) {
    activeDrag.current = current;
    setDrag(current);
  }

  function move(id: string, to: Exclude<GoalColumn, "archived">) {
    setLastMove({ id, to });
    setMessage(null);
    void mutation.save(goalPhaseCommand(id, to), goalDetailsSchema, (value) => {
      onMoved(value);
      setMessage(`Статус цели: «${GOAL_PHASE_LABELS[value.goal.phase]}».`);
    });
  }

  return <>
    {message && <p className="sr-only" role="status">{message}</p>}
    {mutation.error && <div className="mb-4 grid gap-2">
      <MutationError error={mutation.error} uncertain={mutation.uncertain} />
      {mutation.uncertain && lastMove && <button type="button" disabled={mutation.pending} onClick={() => move(lastMove.id, lastMove.to)}
        className="action-link-secondary action-compact justify-self-start">Повторить запрос</button>}
    </div>}
    <div className="grid gap-3 lg:grid-cols-5" aria-busy={mutation.pending} data-testid="goals-board">
      {GOAL_COLUMNS.map((column) => <GoalBoardColumn key={column} column={column} count={columns[column].length}
        previewCard={drag?.over === column && dragged
          ? <GoalBoardCard value={dragged} preferences={preferences} label={labelOf(dragged.goal.domain_key)} />
          : null}
        draggable={dragEnabled}
        onOver={(event) => {
          const current = activeDrag.current;
          if (!current || !canMoveGoal(current.from, column)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          if (current.over !== column) showDrag({ ...current, over: column });
        }}
        onLeave={(event) => {
          const current = activeDrag.current;
          if (current?.over === column && !(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) showDrag({ ...current, over: null });
        }}
        onDrop={(event) => {
          const current = activeDrag.current;
          if (!current || !canMoveGoal(current.from, column)) return;
          event.preventDefault();
          showDrag(null);
          if (column === "archived") setArchiving(current.id);
          else move(current.id, column);
        }}>
        {columns[column].map((value) => {
          const { id, domain_key } = value.goal;
          const draggable = dragAllowed && column !== "archived";
          return <div key={id} className={drag?.id === id ? "rounded-xl border border-dashed border-border-strong [&>*]:opacity-0" : undefined}>
            <GoalBoardCard value={value} preferences={preferences} label={labelOf(domain_key)} actions={{
              href: hrefOf(id), selected: selected === id, draggable, onDelete: () => onDelete(id),
              onDragStart: (event) => {
                if (!draggable) { event.preventDefault(); return; }
                event.dataTransfer.setData("text/plain", id);
                event.dataTransfer.effectAllowed = "move";
                // The target column draws the drag preview, so the browser only needs a transparent drag image.
                const image = document.createElement("canvas");
                image.width = image.height = 1;
                event.dataTransfer.setDragImage(image, 0, 0);
                showDrag({ id, from: column, over: null });
              }, onDragEnd: () => showDrag(null),
            }} />
          </div>;
        })}
      </GoalBoardColumn>)}
    </div>
    {archiving && <ArchiveGoalDialog id={archiving} close={() => setArchiving(null)} onArchived={(value) => {
      setArchiving(null);
      onMoved(value);
      setMessage("Цель перенесена в архив. История сохранена.");
    }} />}
  </>;
}
