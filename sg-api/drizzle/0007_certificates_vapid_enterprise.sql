CREATE TABLE IF NOT EXISTS "certificate_templates" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL UNIQUE,
  "description" text DEFAULT '' NOT NULL,
  "is_default" boolean DEFAULT false NOT NULL,
  "layout" text DEFAULT 'executive' NOT NULL,
  "primary_color" text DEFAULT '#D97706' NOT NULL,
  "secondary_color" text DEFAULT '#0F172A' NOT NULL,
  "accent_color" text DEFAULT '#F59E0B' NOT NULL,
  "background_color" text DEFAULT '#FFFFFF' NOT NULL,
  "text_color" text DEFAULT '#111C2A' NOT NULL,
  "border_style" text DEFAULT 'double' NOT NULL,
  "title_text" text DEFAULT 'Certificado de Conclusão' NOT NULL,
  "subtitle_text" text DEFAULT 'Certificamos para os devidos fins que' NOT NULL,
  "body_template" text DEFAULT 'concluiu com êxito o treinamento "{{trainingTitle}}" em {{completedDate}}, atendendo a todos os requisitos de aproveitamento.' NOT NULL,
  "footer_text" text DEFAULT '' NOT NULL,
  "signer_name" text,
  "signer_role" text,
  "secondary_signer_name" text,
  "secondary_signer_role" text,
  "logo_url" text,
  "background_image_url" text,
  "show_qr_code" boolean DEFAULT true NOT NULL,
  "show_score" boolean DEFAULT true NOT NULL,
  "show_duration" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "trainings" ADD COLUMN IF NOT EXISTS "certificate_template_id" uuid;
DO $$ BEGIN
 ALTER TABLE "trainings" ADD CONSTRAINT "trainings_certificate_template_id_fk" FOREIGN KEY ("certificate_template_id") REFERENCES "public"."certificate_templates"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "certificates" ADD COLUMN IF NOT EXISTS "template_id" uuid;
ALTER TABLE "certificates" ADD COLUMN IF NOT EXISTS "template_snapshot" jsonb;
ALTER TABLE "certificates" ADD COLUMN IF NOT EXISTS "estimated_minutes" integer;
DO $$ BEGIN
 ALTER TABLE "certificates" ADD CONSTRAINT "certificates_template_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."certificate_templates"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "instance_settings" ADD COLUMN IF NOT EXISTS "vapid_public_key" text;
ALTER TABLE "instance_settings" ADD COLUMN IF NOT EXISTS "vapid_private_key" text;
ALTER TABLE "instance_settings" ADD COLUMN IF NOT EXISTS "vapid_subject" text;

CREATE TABLE IF NOT EXISTS "push_subscriptions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" text NOT NULL REFERENCES "public"."user"("id") ON DELETE cascade,
  "endpoint" text NOT NULL UNIQUE,
  "p256dh" text NOT NULL,
  "auth" text NOT NULL,
  "user_agent" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "push_subscriptions_user_idx" ON "push_subscriptions" USING btree ("user_id");
