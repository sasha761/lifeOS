import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiFailureSchema, apiResponseSchema, goalBatchResultSchema, goalDetailsResponseSchema } from "@lifeos/contracts";
import { createGoalMeasurementsUnitOfWork, createGoalsReadRepository, createGoalsUnitOfWork } from "@lifeos/db";
import { createGoalMeasurementsService, createGoalsReader, createGoalsService } from "@lifeos/domain";
import type { GoalsUnitOfWork } from "@lifeos/domain";
import { newOnboardingChoice } from "@lifeos/domain/onboarding";
import { createGoalsRoutes } from "../../server/goals.ts";
import { createAuthHarness, databaseOperation, TEST_ORIGIN } from "./support/auth-harness.ts";
import type { AuthHarness, TestUser } from "./support/auth-harness.ts";

const users = ["owner", "other", "invalid", "rollback"] as const;
const accounts = new Map<(typeof users)[number], TestUser>();
let harness: AuthHarness;
let unit: GoalsUnitOfWork;
let routes: ReturnType<typeof createGoalsRoutes>;
const batchResponse = apiResponseSchema(goalBatchResultSchema);
const purchase = { ...newOnboardingChoice("finance", "big_purchase"), subject: "поездку", target: "1 500,25" };
const debt = { ...newOnboardingChoice("finance", "debt"), baseline: "800", currency: "USD" as const };
const finance = { domain_key: "finance", choices: [purchase, debt] };
const own = { domain_key: "work", choices: [{ ...newOnboardingChoice("work", "own"), subject: "Подготовить портфолио" }] };

function adapters(goalsUnit: GoalsUnitOfWork) {
  return createGoalsRoutes({ resolveAuth: () => harness.auth, resolveGoals: () => createGoalsService(goalsUnit),
    resolveMeasurements: () => createGoalMeasurementsService(createGoalMeasurementsUnitOfWork(harness.database.db)),
    resolveReader: () => createGoalsReader(createGoalsReadRepository(harness.database.db)), log: () => undefined });
}
beforeAll(async () => {
  harness = await createAuthHarness({ suite: "lfs228_batch", users });
  for (const label of users) accounts.set(label, await harness.signUp(label));
  unit = createGoalsUnitOfWork(harness.database.db);
  routes = adapters(unit);
});
afterAll(async () => { await harness?.close(); });

function request(path: string, who: TestUser | undefined, { method = "POST", body, key = randomUUID(), origin = TEST_ORIGIN }: {
  method?: string; body?: unknown; key?: string | null; origin?: string;
} = {}) {
  const headers = new Headers({ origin });
  if (who) headers.set("cookie", who.cookie);
  if (key) headers.set("idempotency-key", key);
  if (body !== undefined) headers.set("content-type", "application/json");
  return new Request(`${TEST_ORIGIN}/api/v1/goals${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}
const batch = (who: TestUser, body: unknown, key?: string) => routes.batch.POST(request("/batch", who, { body, key }));
async function result(response: Response) {
  expect(response.status).toBe(200);
  return batchResponse.parse(await response.json()).data!;
}
const goalsOf = (who: TestUser) => databaseOperation(async () => (await harness.database.pool.query<{
  id: string; title: string; origin: string; kind: string; measurement_mode: string; unit: string | null; target: string | null;
}>("SELECT id, title, origin, kind, measurement_mode, unit, target::text FROM goals WHERE user_id = $1 ORDER BY created_at, id", [who.userId])).rows);
const totals = (who: TestUser) => databaseOperation(async () => (await harness.database.pool.query<{
  goals: number; events: number; receipts: number;
}>(`SELECT (SELECT count(*) FROM goals WHERE user_id = $1)::int AS goals,
  (SELECT count(*) FROM activity_events WHERE user_id = $1)::int AS events,
  (SELECT count(*) FROM goal_batch_receipts WHERE user_id = $1)::int AS receipts`, [who.userId])).rows[0]);

describe("POST /api/v1/goals/batch", () => {
  it("creates finance goals using the catalog and replays the same IDs concurrently and after deletion", async () => {
    const owner = accounts.get("owner")!;
    const other = accounts.get("other")!;
    const key = randomUUID();
    const pair = await Promise.all([batch(owner, finance, key), batch(owner, finance, key)]);
    const [first, replay] = await Promise.all(pair.map(result));
    expect(replay).toEqual(first);
    const created = await goalsOf(owner);
    expect(created.find(({ id }) => id === first!.goal_ids[0])).toMatchObject({
      title: "Накопить на поездку", kind: "numeric", origin: "manual", unit: "NOK", target: "1500.25", measurement_mode: "contributions",
    });
    expect(created.find(({ id }) => id === first!.goal_ids[1])).toMatchObject({
      title: "Закрыть долг", kind: "numeric", origin: "manual", unit: "USD", target: "0", measurement_mode: "contributions",
    });
    expect(await totals(owner)).toEqual({ goals: 2, events: 2, receipts: 1 });
    expect((await batch(owner, own, key)).status).toBe(409);
    expect((await routes.collection.POST(request("", owner, { key, body: { kind: "unmeasured", title: "Повтор", domain_key: "work" } }))).status).toBe(409);
    expect((await routes.goal.DELETE(request(`/${first!.goal_ids[0]}`, owner, { method: "DELETE", key }), { params: Promise.resolve({ goalId: first!.goal_ids[0]! }) })).status).toBe(409);

    const single = await result(await batch(other, own, key));
    expect(single.goal_ids).toHaveLength(1);
    expect(single.goal_ids).not.toContain(first!.goal_ids[0]);
    const foreign = await routes.goal.GET(request(`/${first!.goal_ids[0]}`, other, { method: "GET" }), { params: Promise.resolve({ goalId: first!.goal_ids[0]! }) });
    expect(foreign.status).toBe(404);
    const ownGoal = await routes.goal.GET(request(`/${single.goal_ids[0]}`, other, { method: "GET" }), { params: Promise.resolve({ goalId: single.goal_ids[0]! }) });
    expect(goalDetailsResponseSchema.parse(await ownGoal.json()).data?.goal).toMatchObject({ origin: "manual", kind: "unmeasured", title: own.choices[0]!.subject });

    const contexts = { params: Promise.resolve({ goalId: first!.goal_ids[0]! }) };
    expect((await routes.goal.DELETE(request(`/${first!.goal_ids[0]}`, owner, { method: "DELETE" }), contexts)).status).toBe(200);
    expect(await result(await batch(owner, finance, key))).toEqual(first);
    expect(await goalsOf(owner)).toHaveLength(1);
  });

  it("rejects guest writes, invalid origin, invalid choices and a missing idempotency key", async () => {
    const invalid = accounts.get("invalid")!;
    expect((await routes.batch.POST(request("/batch", undefined, { body: finance }))).status).toBe(401);
    expect((await routes.batch.POST(request("/batch", invalid, { origin: "https://elsewhere.example", body: finance }))).status).toBe(403);
    expect((await routes.batch.POST(request("/batch", invalid, { key: null, body: finance }))).status).toBe(400);
    expect((await batch(invalid, { ...finance, user_id: "someone" })).status).toBe(400);
    expect((await batch(invalid, { ...finance, choices: [debt, debt] })).status).toBe(400);
    const response = await batch(invalid, { ...finance, choices: [purchase, { ...debt, baseline: "0" }] });
    expect(response.status).toBe(400);
    expect(apiFailureSchema.parse(await response.json()).errors[0]?.field).toBe("finance.debt");
    expect(await totals(invalid)).toEqual({ goals: 0, events: 0, receipts: 0 });
  });

  it("rolls back the first goal and its audit when the second write fails", async () => {
    const rollback = accounts.get("rollback")!;
    const failing = adapters({ ...unit, runBatch: (actor, command, operation) => unit.runBatch(actor, command, (transaction) => {
      let writes = 0;
      return operation({ ...transaction, goals: { async create(...args) {
        if (++writes === 2) throw new Error("Forced failure on the second goal");
        return transaction.goals.create(...args);
      } } });
    }) });
    const key = randomUUID();
    expect((await failing.batch.POST(request("/batch", rollback, { body: finance, key }))).status).toBe(500);
    expect(await totals(rollback)).toEqual({ goals: 0, events: 0, receipts: 0 });
    expect((await result(await batch(rollback, finance, key))).goal_ids).toHaveLength(2);
    expect(await totals(rollback)).toEqual({ goals: 2, events: 2, receipts: 1 });
  });
});
