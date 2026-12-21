ALTER TABLE "quizzes" DROP CONSTRAINT IF EXISTS "quizzes_training_id_unique";
ALTER TABLE "quizzes" ADD COLUMN IF NOT EXISTS "after_step_id" uuid;
ALTER TABLE "quizzes" ADD COLUMN IF NOT EXISTS "quiz_order" integer DEFAULT 0 NOT NULL;
DO $$ BEGIN
 ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_after_step_id_training_steps_id_fk" FOREIGN KEY ("after_step_id") REFERENCES "public"."training_steps"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS "quizzes_training_order_idx" ON "quizzes" USING btree ("training_id","quiz_order");
ALTER TABLE "training_versions" ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'draft' NOT NULL;
ALTER TABLE "training_versions" ADD COLUMN IF NOT EXISTS "published_at" timestamp with time zone;
UPDATE "training_versions" SET "status" = 'published', "published_at" = "created_at" WHERE "published_by" IS NOT NULL;
