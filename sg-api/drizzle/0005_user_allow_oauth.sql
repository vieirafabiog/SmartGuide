ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "allow_oauth" boolean DEFAULT true NOT NULL;
