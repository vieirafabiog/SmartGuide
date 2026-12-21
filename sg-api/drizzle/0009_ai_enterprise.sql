CREATE TABLE IF NOT EXISTS "ai_providers" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "provider_type" text NOT NULL,
  "model" text NOT NULL,
  "base_url" text,
  "encrypted_api_key" text,
  "api_key_last4" text,
  "custom_headers_json" jsonb,
  "max_tokens" integer DEFAULT 1024 NOT NULL,
  "temperature" real DEFAULT 0.2 NOT NULL,
  "is_active" boolean DEFAULT false NOT NULL,
  "created_by" text REFERENCES "user"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "ai_settings" (
  "id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
  "is_enabled" boolean DEFAULT false NOT NULL,
  "active_provider_id" uuid REFERENCES "ai_providers"("id") ON DELETE SET NULL,
  "allowed_roles" text[] DEFAULT ARRAY['admin','manager','creator','user']::text[] NOT NULL,
  "allowed_group_ids" text[] DEFAULT ARRAY[]::text[] NOT NULL,
  "allow_training_qa" boolean DEFAULT true NOT NULL,
  "allow_self_analytics" boolean DEFAULT true NOT NULL,
  "allow_team_analytics" boolean DEFAULT true NOT NULL,
  "manager_scope" text DEFAULT 'managed_groups' NOT NULL,
  "daily_message_limit" integer DEFAULT 50 NOT NULL,
  "monthly_token_limit" integer DEFAULT 500000 NOT NULL,
  "system_instructions" text DEFAULT '' NOT NULL,
  "last_indexed_at" timestamp with time zone,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

INSERT INTO "ai_settings" ("id") VALUES (1) ON CONFLICT ("id") DO NOTHING;

CREATE TABLE IF NOT EXISTS "ai_user_overrides" (
  "user_id" text PRIMARY KEY REFERENCES "user"("id") ON DELETE CASCADE NOT NULL,
  "mode" text NOT NULL,
  "daily_message_limit_override" integer,
  "reason" text DEFAULT '' NOT NULL,
  "updated_by" text REFERENCES "user"("id") ON DELETE SET NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "ai_conversations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_ai_conversations_user" ON "ai_conversations" ("user_id", "updated_at" DESC);

CREATE TABLE IF NOT EXISTS "ai_messages" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "conversation_id" uuid NOT NULL REFERENCES "ai_conversations"("id") ON DELETE CASCADE,
  "role" text NOT NULL,
  "content" text NOT NULL,
  "citations_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "provider_name" text,
  "model" text,
  "input_tokens" integer DEFAULT 0 NOT NULL,
  "output_tokens" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_ai_messages_conv" ON "ai_messages" ("conversation_id", "created_at" ASC);

CREATE TABLE IF NOT EXISTS "ai_audit_logs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "conversation_id" uuid,
  "provider_id" uuid,
  "provider_name" text DEFAULT '' NOT NULL,
  "model" text DEFAULT '' NOT NULL,
  "status" text NOT NULL,
  "input_tokens" integer DEFAULT 0 NOT NULL,
  "output_tokens" integer DEFAULT 0 NOT NULL,
  "latency_ms" integer DEFAULT 0 NOT NULL,
  "consulted_training_ids" text[] DEFAULT ARRAY[]::text[] NOT NULL,
  "tools_used" text[] DEFAULT ARRAY[]::text[] NOT NULL,
  "error_code" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_ai_audit_created" ON "ai_audit_logs" ("created_at" DESC);
CREATE INDEX IF NOT EXISTS "idx_ai_audit_user_created" ON "ai_audit_logs" ("user_id", "created_at" DESC);

CREATE TABLE IF NOT EXISTS "ai_knowledge_chunks" (
  "step_id" uuid PRIMARY KEY REFERENCES "training_steps"("id") ON DELETE CASCADE NOT NULL,
  "training_id" uuid NOT NULL REFERENCES "trainings"("id") ON DELETE CASCADE,
  "training_title" text NOT NULL,
  "step_title" text NOT NULL,
  "step_order" integer DEFAULT 0 NOT NULL,
  "plain_text" text DEFAULT '' NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_ai_knowledge_training" ON "ai_knowledge_chunks" ("training_id");
