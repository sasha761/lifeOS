import { sql } from "drizzle-orm";
import { check, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { GOAL_BATCH_MAX } from "@lifeos/contracts";
import { user } from "./auth.ts";

/** Replays the IDs from the original creation even after one of the goals is deleted. */
export const goalBatchReceipts = pgTable("goal_batch_receipts", {
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  idempotencyKey: text("idempotency_key").notNull(),
  requestHash: text("request_hash").notNull(),
  goalIds: uuid("goal_ids").array().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).defaultNow().notNull(),
}, (table) => [
  primaryKey({ name: "goal_batch_receipts_pk", columns: [table.userId, table.idempotencyKey] }),
  check("goal_batch_receipts_key_check", sql`char_length(${table.idempotencyKey}) BETWEEN 1 AND 128 AND ${table.idempotencyKey} !~ '[^A-Za-z0-9._:-]'`),
  check("goal_batch_receipts_hash_check", sql`${table.requestHash} ~ '^[0-9a-f]{64}$'`),
  check("goal_batch_receipts_ids_check", sql`cardinality(${table.goalIds}) BETWEEN 1 AND ${GOAL_BATCH_MAX} AND array_position(${table.goalIds}, NULL) IS NULL`.inlineParams()),
  check("goal_batch_receipts_time_check", sql`isfinite(${table.createdAt})`),
]);
