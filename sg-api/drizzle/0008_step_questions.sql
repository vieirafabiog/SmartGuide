CREATE TABLE IF NOT EXISTS "step_questions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "training_id" uuid NOT NULL REFERENCES "public"."trainings"("id") ON DELETE cascade,
  "step_id" uuid NOT NULL REFERENCES "public"."training_steps"("id") ON DELETE cascade,
  "user_id" text NOT NULL REFERENCES "public"."user"("id") ON DELETE cascade,
  "subject" text NOT NULL,
  "body" text NOT NULL,
  "is_private" boolean DEFAULT false NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "answer" text,
  "answered_by" text REFERENCES "public"."user"("id") ON DELETE set null,
  "answered_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "step_questions_step_created_idx" ON "step_questions" USING btree ("step_id","created_at");
CREATE INDEX IF NOT EXISTS "step_questions_user_status_idx" ON "step_questions" USING btree ("user_id","status");
CREATE INDEX IF NOT EXISTS "step_questions_training_status_idx" ON "step_questions" USING btree ("training_id","status");
