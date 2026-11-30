CREATE TABLE "goal_batch_receipts" (
	"user_id" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"request_hash" text NOT NULL,
	"goal_ids" uuid[] NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goal_batch_receipts_pk" PRIMARY KEY("user_id","idempotency_key"),
	CONSTRAINT "goal_batch_receipts_key_check" CHECK (char_length("goal_batch_receipts"."idempotency_key") BETWEEN 1 AND 128 AND "goal_batch_receipts"."idempotency_key" !~ '[^A-Za-z0-9._:-]'),
	CONSTRAINT "goal_batch_receipts_hash_check" CHECK ("goal_batch_receipts"."request_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "goal_batch_receipts_ids_check" CHECK (cardinality("goal_batch_receipts"."goal_ids") BETWEEN 1 AND 3 AND array_position("goal_batch_receipts"."goal_ids", NULL) IS NULL),
	CONSTRAINT "goal_batch_receipts_time_check" CHECK (isfinite("goal_batch_receipts"."created_at"))
);
--> statement-breakpoint
ALTER TABLE "goal_batch_receipts" ADD CONSTRAINT "goal_batch_receipts_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE cascade ON UPDATE no action;
