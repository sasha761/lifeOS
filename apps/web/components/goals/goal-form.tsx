"use client";

import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { goalDetailsSchema, GOAL_UNITS } from "@lifeos/contracts";
import type { Goal, UserPreferences } from "@lifeos/contracts";
import { Field, focusFirstInvalid, FormAlert, SubmitButton } from "../auth/form-parts.tsx";
import { SegmentedChoice } from "../ui/segmented-choice.tsx";
import { goalFormInput } from "../../lib/goal-form-input.ts";
import type { GoalFieldErrors } from "../../lib/goal-form-input.ts";
import { goalUnitOptionLabel, MEASUREMENT_MODE_LABELS } from "../../lib/goal-presentation.ts";
import { DateField, inputClass, MutationError, TextArea, useGoalMutation } from "./shared.tsx";

// Stage 2 knows two directions; «Количество за период» from the mockup needs a metric mode that does not exist yet.
const MEASUREMENT_MODES = Object.entries(MEASUREMENT_MODE_LABELS).map(([value, label]) => ({ value, label }));
const DIRECTIONS = [{ value: "increase", label: "Увеличить до значения" }, { value: "decrease", label: "Уменьшить до значения" }] as const;

/** «Предпросмотр» from mockup 10: the formula with the numbers the user typed, and why there is no 0%. */
function FormulaPreview({ baseline, target, contributions, decrease }: { baseline: string; target: string; contributions: boolean; decrease: boolean }) {
  const start = baseline.trim() || "старт";
  const goal = target.trim() || "цель";
  return <p className="rounded-[10px] border bg-surface-2 px-3 py-2.5 text-xs leading-5 text-muted-foreground" aria-live="polite">
    {contributions && <>Текущее значение = старт {decrease ? "−" : "+"} сумма взносов. </>}
    Прогресс = {decrease ? `(${start} − текущее) / (${start} − ${goal})` : `(текущее − ${start}) / (${goal} − ${start})`}. До первой записи данных о прогрессе нет.
  </p>;
}

/**
 * Mockup 10: one row Единица / Старт / Цель / Срок; the deadline is an optional date (end of that day in the account's
 * zone). Editing shows the same definition fields while the goal has no measurements (LFS-217); after the first
 * measurement only the title, description and dates change. An edit has its own row «Дата начала · Срок» (LFS-225: the
 * start is the beginning of that day); a goal without measurements has no definition at all.
 */
export function GoalFields({ initial, definitionEditable = false, measurementModeLocked = false, replacesExample = false, preferences, errors }: { initial: Goal; definitionEditable?: boolean; measurementModeLocked?: boolean; replacesExample?: boolean; preferences: UserPreferences; errors: GoalFieldErrors }) {
  const [unit, setUnit] = useState<string>(initial.unit ?? "NOK");
  const [baseline, setBaseline] = useState(initial.baseline ?? "0");
  const [target, setTarget] = useState(initial.target ?? "");
  const [mode, setMode] = useState<string>(initial.measurement_mode ?? "current_value");
  const [direction, setDirection] = useState<string>(initial.direction ?? "increase");
  const preview = <FormulaPreview baseline={baseline} target={target} contributions={mode === "contributions"} decrease={direction === "decrease"} />;
  const numeric = initial.kind === "numeric";
  const hint = <p id="goal-fields-hint" className="-mt-1 text-xs leading-5 text-muted-foreground">
    {definitionEditable ? "NOK и $ — до 2 знаков после запятой, шт. и мин — целые. " : ""}Дата начала — с начала выбранного дня, срок — до его конца ({preferences.timezone}).
    {replacesExample && " Если изменить определение цели или режим измерений, примерное измерение удалится: оно относится к прежним значениям."}</p>;
  const deadline = <DateField name="due_at" label="Срок · необязательно" describedBy="goal-fields-hint" initial={initial.due_at} timeZone={preferences.timezone} errors={errors} />;
  const dates = <div className="grid gap-2.5 sm:max-w-md sm:grid-cols-2">
    <DateField name="starts_at" label="Дата начала · необязательно" describedBy="goal-fields-hint" initial={initial.starts_at} timeZone={preferences.timezone} errors={errors} clearLabel="Убрать дату начала" />
    {deadline}</div>;
  const definition = <>
    <SegmentedChoice name="direction" legend="Как считать прогресс" options={DIRECTIONS} defaultValue={direction} onValueChange={setDirection} error={errors.direction} />
    {measurementModeLocked ? <p className="text-xs text-muted-foreground">Режим измерений · {MEASUREMENT_MODE_LABELS[initial.measurement_mode ?? "current_value"]}</p>
      : <SegmentedChoice name="measurement_mode" legend="Режим измерений" options={MEASUREMENT_MODES} defaultValue={mode} onValueChange={setMode} error={errors.measurement_mode} />}
    <div className="grid grid-cols-2 items-start gap-2.5 sm:grid-cols-3">
      <div className="grid min-w-0 gap-1.5"><label htmlFor="unit" className="field-label">Единица</label>
        <select id="unit" name="unit" value={unit} onChange={(event) => setUnit(event.target.value)} className={inputClass}>{GOAL_UNITS.map((value) => <option key={value} value={value}>{goalUnitOptionLabel(value)}</option>)}</select></div>
      <Field id="baseline" name="baseline" type="text" inputMode="decimal" label="Старт" labelClassName="field-label" defaultValue={initial.baseline ?? "0"} required error={errors.baseline} onChange={(event) => setBaseline(event.target.value)} />
      <Field id="target" name="target" type="text" inputMode="decimal" label="Цель" labelClassName="field-label" defaultValue={initial.target ?? undefined} required error={errors.target} onChange={(event) => setTarget(event.target.value)} />
    </div>
    {unit === "custom" && <Field id="unit_label" name="unit_label" label="Название своей единицы" labelClassName="field-label" required maxLength={40} defaultValue={initial.unit_label ?? undefined} error={errors.unit_label} placeholder="км" />}
  </>;
  const title = <Field id="title" name="title" label="Название" labelClassName="field-label" required maxLength={200} defaultValue={initial.title} error={errors.title} />;
  const description = <TextArea name="description" label="Описание (необязательно)" initial={initial.description} maxLength={4000} errors={errors} rows={2} />;
  if (definitionEditable && numeric) return <>{title}{definition}{dates}{hint}{description}{preview}</>;
  return <>
    {title}{description}
    {dates}
    {hint}
    {numeric && <p className="text-xs leading-5 text-muted-foreground">Старт и цель фиксируются после первого измерения, чтобы история измерений не меняла смысл.</p>}
  </>;
}

/** Edit an existing goal. */
export function GoalForm({ initial, definitionEditable, measurementModeLocked, replacesExample, preferences, saved, onBusyChange, cancel }: { initial: Goal; definitionEditable?: boolean; measurementModeLocked?: boolean; replacesExample?: boolean; preferences: UserPreferences; saved(): void; onBusyChange?(busy: boolean): void; cancel?: ReactNode }) {
  const mutation = useGoalMutation();
  const [errors, setErrors] = useState<GoalFieldErrors>({});
  useEffect(() => { onBusyChange?.(mutation.pending || mutation.uncertain); }, [mutation.pending, mutation.uncertain, onBusyChange]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mutation.pending) return;
    const form = event.currentTarget;
    const result = mutation.uncertain ? null : goalFormInput(new FormData(form), preferences.timezone);
    if (result?.errors) { setErrors(result.errors); focusFirstInvalid(form); return; }
    setErrors({});
    await mutation.save({ url: `/api/v1/goals/${initial.id}`, method: "PATCH", body: result?.data }, goalDetailsSchema, saved);
  }
  const locked = mutation.pending || mutation.uncertain;
  return <form onSubmit={submit} noValidate aria-busy={mutation.pending} className="grid gap-3.5">
    <MutationError error={mutation.error} uncertain={mutation.uncertain} />
    {errors.form && <FormAlert tone="error">{errors.form}</FormAlert>}
    <fieldset disabled={locked} className="grid min-w-0 gap-3.5"><legend className="sr-only">Параметры цели</legend>
      <GoalFields initial={initial} definitionEditable={definitionEditable} measurementModeLocked={measurementModeLocked} replacesExample={replacesExample} preferences={preferences} errors={errors} /></fieldset>
    <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
      <p className="mr-auto min-w-0 grow basis-60 text-xs leading-5 text-muted-foreground sm:basis-48">Изменения попадут в журнал действий.</p>
      {cancel}
      <SubmitButton className="action-compact" pending={mutation.pending} pendingLabel="Сохраняем…">{mutation.uncertain ? "Повторить сохранение" : "Сохранить изменения цели"}</SubmitButton>
    </div>
  </form>;
}
