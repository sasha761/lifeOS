import {
  createGoalBatchInputSchema, createGoalInputSchema, GOAL_DEFINITION_FIELDS, GOAL_METADATA_FIELDS, goalCommandOptionsSchema, goalIdSchema, setGoalPhaseInputSchema, updateGoalInputSchema,
} from "@lifeos/contracts";
import type { CreateGoalBatchInput, CreateGoalInput, Goal, GoalBatchResult, GoalCommandOptions, GoalDeletion, GoalPhase, UpdateGoalInput } from "@lifeos/contracts";
import type { Actor } from "./actor.ts";
import { ConflictError, InvalidInputError, NotFoundError } from "./errors.ts";
import { requireFound, requireOwned } from "./ownership.ts";
import { goalAuditSnapshot, measurementDeletedEvent } from "./events.ts";
import type { ActivityEventWriter } from "./events.ts";
import type { GoalMeasurementsRepository } from "./goal-measurements.ts";
import { buildOnboardingSphereGoals } from "./onboarding-catalog.ts";

/** Each operation is scoped to the verified actor in SQL; no unscoped resource lookup is allowed. */
export type GoalsRepository = {
  /**
   * `origin` is assigned by the server only: `manual` unless the example command creates a `starter` goal (LFS-218). The
   * phase is `planned` when the start lies after the moment of creation, otherwise `in_progress` (LFS-225).
   */
  create(actor: Actor, input: CreateGoalInput, options?: { origin?: Goal["origin"] }): Promise<Goal>;
  find(actor: Actor, id: string): Promise<Goal | null>;
  /**
   * Atomic update conditional on status=active and, when the input carries a definition, on the goal having no own
   * measurements (LFS-217; example measurements are removed first, LFS-218). An example goal becomes `manual` in the
   * same statement. Null means missing, foreign, concurrently archived or measured.
   */
  updateActive(actor: Actor, id: string, input: UpdateGoalInput): Promise<Goal | null>;
  /** Whether the owned goal has a measurement of the person's own (not an example); called under the goal row lock. */
  hasOwnMeasurements(actor: Actor, id: string): Promise<boolean>;
  hasMeasurementHistory(actor: Actor, id: string): Promise<boolean>;
  /** An example goal becomes the person's own (`starter` → `manual`, LFS-218); null if it was not an example. */
  claimExample(actor: Actor, id: string): Promise<Goal | null>;
  /** Atomic phase change of an active goal with the time of the change (LFS-225); null if missing, foreign or archived. */
  setPhase(actor: Actor, id: string, phase: GoalPhase): Promise<Goal | null>;
  /** Atomic transition to archived, or the unchanged row if already archived; never hard deletes. */
  archive(actor: Actor, id: string): Promise<Goal | null>;
  /** Owner-scoped hard delete; dependent rows cascade in the same transaction. */
  deleteGoal(actor: Actor, id: string): Promise<Goal | null>;
};

export type GoalsService = {
  create(actor: Actor, input: unknown, options: unknown): Promise<Goal>;
  createBatch(actor: Actor, input: unknown, options: unknown): Promise<GoalBatchResult>;
  get(actor: Actor, id: unknown): Promise<Goal>;
  update(actor: Actor, id: unknown, input: unknown, options: unknown): Promise<Goal>;
  archive(actor: Actor, id: unknown, options: unknown): Promise<Goal>;
  /** `{ phase }` (LFS-225): the person's own status of an active goal, for both kinds; nothing changes it automatically. */
  setPhase(actor: Actor, id: unknown, input: unknown, options: unknown): Promise<Goal>;
  deleteGoal(actor: Actor, id: unknown, options: unknown): Promise<GoalDeletion>;
};

export type GoalCommand = GoalCommandOptions & {
  operation: "create" | "update" | "archive" | "phase";
  targetId: string | null;
  /** What the request fingerprint covers: the parsed input (for creation without the LFS-225 defaults, see `createFingerprint`). */
  input: unknown;
};
export type GoalCommandOutcome = { kind: "success"; goal: Goal } | { kind: "conflict" | "not_found" };
export type GoalTransaction = { goals: GoalsRepository; measurements: Pick<GoalMeasurementsRepository, "removeExamples">; events: ActivityEventWriter };
export type GoalDeletionCommand = GoalCommandOptions & { operation: "delete"; targetId: string; input: null };
export type GoalDeletionOutcome = { kind: "success"; result: GoalDeletion } | { kind: "conflict" | "not_found" };
export type GoalBatchCommand = GoalCommandOptions & { operation: "create_batch"; targetId: null; input: CreateGoalBatchInput };
export type GoalBatchTransaction = { goals: Pick<GoalsRepository, "create">; events: ActivityEventWriter };
export type GoalBatchOutcome = { kind: "success"; result: GoalBatchResult } | { kind: "conflict" };
export type GoalsUnitOfWork = {
  goals: Pick<GoalsRepository, "find">;
  run(actor: Actor, command: GoalCommand, operation: (transaction: GoalTransaction) => Promise<Goal>): Promise<GoalCommandOutcome>;
  runDeletion(actor: Actor, command: GoalDeletionCommand, operation: (goals: GoalsRepository) => Promise<GoalDeletion>): Promise<GoalDeletionOutcome>;
  runBatch(actor: Actor, command: GoalBatchCommand, operation: (transaction: GoalBatchTransaction) => Promise<GoalBatchResult>): Promise<GoalBatchOutcome>;
};
function commandOptions(input: unknown): GoalCommandOptions {
  const parsed = goalCommandOptionsSchema.safeParse(input);
  if (!parsed.success) throw new InvalidInputError();
  return parsed.data;
}

function resourceId(value: unknown): string {
  const parsed = goalIdSchema.safeParse(value);
  if (!parsed.success) throw new NotFoundError();
  return parsed.data.toLowerCase();
}

function ownedGoal(actor: Actor, value: Goal | null): Goal {
  const goal = requireFound(value);
  requireOwned(actor, { userId: goal.user_id });
  return goal;
}

async function createAuditedGoal(actor: Actor, input: CreateGoalInput, { goals, events }: GoalBatchTransaction): Promise<Goal> {
  const goal = ownedGoal(actor, await goals.create(actor, input));
  await events.append({ goal_id: goal.id, domain_key: goal.domain_key, target_type: "goal", target_id: goal.id, schema_version: 1,
    event_type: "goal.created", payload: { before: null, after: goalAuditSnapshot(goal) } });
  return goal;
}

/**
 * The defaults LFS-225 added to a parsed creation (`kind: numeric`, `starts_at: null`) stay out of the fingerprint, so a
 * retry of a request first sent before the upgrade still matches its receipt instead of becoming a conflict (ADR-013).
 */
function createFingerprint(input: CreateGoalInput): Record<string, unknown> {
  const { kind, starts_at: startsAt, ...rest } = input;
  if ("measurement_mode" in rest && rest.measurement_mode === "current_value") delete rest.measurement_mode;
  return { ...rest, ...(kind === "numeric" ? {} : { kind }), ...(startsAt === null ? {} : { starts_at: startsAt }) };
}

export function createGoalsService(unit: GoalsUnitOfWork): GoalsService {
  async function execute(actor: Actor, command: GoalCommand, operation: (transaction: GoalTransaction) => Promise<Goal>): Promise<Goal> {
    const result = await unit.run(actor, command, operation);
    if (result.kind === "conflict") throw new ConflictError();
    if (result.kind === "not_found") throw new NotFoundError();
    if (result.kind !== "success") throw new Error("Invalid goal command outcome.");
    return ownedGoal(actor, result.goal);
  }
  return {
    async deleteGoal(actor, id, options) {
      const key = resourceId(id);
      const outcome = await unit.runDeletion(actor, { ...commandOptions(options), operation: "delete", targetId: key, input: null }, async (goals) => {
        // Same parent lock order as measurement writes. Archived goals may also be deleted.
        ownedGoal(actor, await goals.find(actor, key));
        const deleted = ownedGoal(actor, await goals.deleteGoal(actor, key));
        return { id: deleted.id, user_id: actor.userId, deleted: true };
      });
      if (outcome.kind === "conflict") throw new ConflictError();
      if (outcome.kind === "not_found") throw new NotFoundError();
      if (outcome.kind !== "success") throw new Error("Invalid goal deletion outcome.");
      requireOwned(actor, { userId: outcome.result.user_id });
      return outcome.result;
    },
    async create(actor, input, options) {
      const parsed = createGoalInputSchema.safeParse(input);
      if (!parsed.success) throw new InvalidInputError();
      return execute(actor, { ...commandOptions(options), operation: "create", targetId: null, input: createFingerprint(parsed.data) },
        (transaction) => createAuditedGoal(actor, parsed.data, transaction));
    },
    async createBatch(actor, input, options) {
      const parsed = createGoalBatchInputSchema.safeParse(input);
      if (!parsed.success) throw new InvalidInputError();
      const context = commandOptions(options);
      const proposals = buildOnboardingSphereGoals(parsed.data.domain_key, parsed.data.choices);
      if (proposals.length !== parsed.data.choices.length) throw new InvalidInputError();
      const inputs = proposals.map((proposal) => {
        if (!proposal.input) throw new InvalidInputError(proposal.key);
        return proposal.input;
      });
      const outcome = await unit.runBatch(actor, { ...context, operation: "create_batch", targetId: null, input: parsed.data }, async (transaction) => {
        const goal_ids: string[] = [];
        for (const input of inputs) {
          goal_ids.push((await createAuditedGoal(actor, input, transaction)).id);
        }
        return { goal_ids };
      });
      if (outcome.kind === "conflict") throw new ConflictError();
      return outcome.result;
    },
    async get(actor, id) {
      return ownedGoal(actor, await unit.goals.find(actor, resourceId(id)));
    },
    async update(actor, id, input, options) {
      const parsed = updateGoalInputSchema.safeParse(input);
      if (!parsed.success) throw new InvalidInputError();
      const key = resourceId(id);
      return execute(actor, { ...commandOptions(options), operation: "update", targetId: key, input: parsed.data }, async ({ goals, measurements, events }) => {
        // The row lock taken by find() is the same parent lock measurement writes take first, so «no measurements»
        // cannot change between the check and the update.
        const current = ownedGoal(actor, await goals.find(actor, key));
        if (current.status === "archived") throw new ConflictError();
        // The kind never changes (LFS-225): a goal without measurements takes no definition.
        if (current.kind === "unmeasured" && (parsed.data.measurement_mode !== undefined || GOAL_DEFINITION_FIELDS.some((field) => parsed.data[field] !== undefined))) throw new ConflictError();
        // One date may be edited alone; together with the stored other one the start is still not later than the deadline.
        const startsAt = parsed.data.starts_at === undefined ? current.starts_at : parsed.data.starts_at;
        const dueAt = parsed.data.due_at === undefined ? current.due_at : parsed.data.due_at;
        if (startsAt && dueAt && startsAt > dueAt) throw new InvalidInputError();
        const edited = [...GOAL_METADATA_FIELDS, ...GOAL_DEFINITION_FIELDS, "measurement_mode" as const]
          .filter((field) => parsed.data[field] !== undefined && parsed.data[field] !== current[field]);
        if (edited.length === 0) return current;
        // Any real edit makes an example the person's own goal (LFS-218); updateActive writes the origin.
        const changed_fields = current.origin === "starter" ? [...edited, "origin" as const] : edited;
        const modeChanged = edited.includes("measurement_mode");
        const redefines = edited.some((field) => (GOAL_DEFINITION_FIELDS as readonly string[]).includes(field));
        // An unchanged definition is not a redefinition: it is dropped, so metadata edits of a measured goal still work.
        const { measurement_mode, ...fields } = parsed.data;
        const metadata = Object.fromEntries(GOAL_METADATA_FIELDS.filter((field) => fields[field] !== undefined).map((field) => [field, fields[field]])) as UpdateGoalInput;
        const input = { ...(redefines ? fields : metadata), ...(modeChanged ? { measurement_mode } : {}) };
        if (redefines || modeChanged) {
          // Only the person's own measurements fix the definition. Example measurements would be reinterpreted by it,
          // so they are removed with an audit fact before the goal changes (the unit FK requires that order).
          if (await goals.hasOwnMeasurements(actor, key) || (modeChanged && await goals.hasMeasurementHistory(actor, key))) throw new ConflictError();
          for (const removed of await measurements.removeExamples(actor, key)) await events.append(measurementDeletedEvent(current, removed));
        }
        const updated = await goals.updateActive(actor, key, input);
        if (!updated) throw new ConflictError();
        ownedGoal(actor, updated);
        await events.append({ goal_id: key, domain_key: updated.domain_key, target_type: "goal", target_id: key, schema_version: 1,
          event_type: "goal.updated", payload: { before: goalAuditSnapshot(current), after: goalAuditSnapshot(updated), changed_fields } });
        return updated;
      });
    },
    async setPhase(actor, id, input, options) {
      const parsed = setGoalPhaseInputSchema.safeParse(input);
      if (!parsed.success) throw new InvalidInputError();
      const key = resourceId(id);
      return execute(actor, { ...commandOptions(options), operation: "phase", targetId: key, input: parsed.data }, async ({ goals, events }) => {
        const current = ownedGoal(actor, await goals.find(actor, key));
        // Archive is terminal (ADR-007). The same phase again changes nothing, like a repeated archive. An example goal
        // stays an example (LFS-218): a phase is not an edit of the goal.
        if (current.status === "archived") throw new ConflictError();
        if (current.phase === parsed.data.phase) return current;
        const updated = await goals.setPhase(actor, key, parsed.data.phase);
        if (!updated) throw new ConflictError();
        ownedGoal(actor, updated);
        await events.append({ goal_id: key, domain_key: updated.domain_key, target_type: "goal", target_id: key, schema_version: 1,
          event_type: "goal.updated", payload: { before: goalAuditSnapshot(current), after: goalAuditSnapshot(updated), changed_fields: ["phase"] } });
        return updated;
      });
    },
    async archive(actor, id, options) {
      const key = resourceId(id);
      return execute(actor, { ...commandOptions(options), operation: "archive", targetId: key, input: null }, async ({ goals, events }) => {
        const current = ownedGoal(actor, await goals.find(actor, key));
        if (current.status === "archived") return current;
        const archived = ownedGoal(actor, await goals.archive(actor, key));
        await events.append({ goal_id: key, domain_key: archived.domain_key, target_type: "goal", target_id: key, schema_version: 1,
          event_type: "goal.archived", payload: { before: goalAuditSnapshot(current), after: goalAuditSnapshot(archived) } });
        return archived;
      });
    },
  };
}
