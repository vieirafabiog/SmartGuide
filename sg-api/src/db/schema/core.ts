import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { SUPPORTED_LOCALES, user } from './auth.js';

export const TRAINING_STATUSES = ['draft', 'published', 'archived'] as const;
export type TrainingStatus = (typeof TRAINING_STATUSES)[number];

export const ATTACHMENT_TYPES = ['image', 'video', 'document'] as const;
export type AttachmentType = (typeof ATTACHMENT_TYPES)[number];

export const PERMISSION_LEVELS = ['owner', 'editor', 'viewer'] as const;
export type PermissionLevel = (typeof PERMISSION_LEVELS)[number];

export const API_KEY_SCOPES = ['users:read', 'users:write', 'trainings:read'] as const;
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

export const ASSIGNMENT_TARGET_TYPES = ['user', 'group'] as const;
export type AssignmentTargetType = (typeof ASSIGNMENT_TARGET_TYPES)[number];

export const QUIZ_QUESTION_TYPES = ['multiple_choice', 'true_false', 'open_ended'] as const;
export type QuizQuestionType = (typeof QUIZ_QUESTION_TYPES)[number];

export const QUIZ_ATTEMPT_STATUSES = ['graded', 'pending_review'] as const;
export type QuizAttemptStatus = (typeof QUIZ_ATTEMPT_STATUSES)[number];

export const TRAINING_LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
export type TrainingLevel = (typeof TRAINING_LEVELS)[number];

export const WEBHOOK_EVENTS = [
  'assignment.created',
  'training.completed',
  'certificate.issued',
  'quiz.passed',
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export const CERTIFICATE_LAYOUTS = ['executive', 'classic', 'modern', 'minimal'] as const;
export type CertificateLayout = (typeof CERTIFICATE_LAYOUTS)[number];

export const CERTIFICATE_BORDER_STYLES = [
  'double',
  'frame',
  'accent_top',
  'accent_left',
  'none',
] as const;
export type CertificateBorderStyle = (typeof CERTIFICATE_BORDER_STYLES)[number];

export const instanceSettings = pgTable('instance_settings', {
  id: integer('id').primaryKey().default(1),
  instanceUuid: uuid('instance_uuid').notNull().unique(),
  siteName: text('site_name').notNull().default('Smart Guide'),
  logoUrl: text('logo_url'),
  defaultLocale: text('default_locale', { enum: SUPPORTED_LOCALES })
    .notNull()
    .default('pt-BR'),
  allowPublicSignup: boolean('allow_public_signup').notNull().default(false),
  certificateSignerName: text('certificate_signer_name'),
  certificateSignerRole: text('certificate_signer_role'),
  certificateFooterText: text('certificate_footer_text'),
  vapidPublicKey: text('vapid_public_key'),
  vapidPrivateKey: text('vapid_private_key'),
  vapidSubject: text('vapid_subject'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const certificateTemplates = pgTable('certificate_templates', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  description: text('description').notNull().default(''),
  isDefault: boolean('is_default').notNull().default(false),
  layout: text('layout', { enum: CERTIFICATE_LAYOUTS }).notNull().default('executive'),
  primaryColor: text('primary_color').notNull().default('#D97706'),
  secondaryColor: text('secondary_color').notNull().default('#0F172A'),
  accentColor: text('accent_color').notNull().default('#F59E0B'),
  backgroundColor: text('background_color').notNull().default('#FFFFFF'),
  textColor: text('text_color').notNull().default('#111C2A'),
  borderStyle: text('border_style', { enum: CERTIFICATE_BORDER_STYLES })
    .notNull()
    .default('double'),
  titleText: text('title_text').notNull().default('Certificado de Conclusão'),
  subtitleText: text('subtitle_text').notNull().default('Certificamos para os devidos fins que'),
  bodyTemplate: text('body_template')
    .notNull()
    .default(
      'concluiu com êxito o treinamento "{{trainingTitle}}" em {{completedDate}}, atendendo a todos os requisitos de aproveitamento.',
    ),
  footerText: text('footer_text').notNull().default(''),
  signerName: text('signer_name'),
  signerRole: text('signer_role'),
  secondarySignerName: text('secondary_signer_name'),
  secondarySignerRole: text('secondary_signer_role'),
  logoUrl: text('logo_url'),
  backgroundImageUrl: text('background_image_url'),
  showQrCode: boolean('show_qr_code').notNull().default(true),
  showScore: boolean('show_score').notNull().default(true),
  showDuration: boolean('show_duration').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const categories = pgTable('categories', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  color: text('color').notNull().default('#3B82F6'),
  icon: text('icon'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const trainings = pgTable(
  'trainings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    coverUrl: text('cover_url'),
    status: text('status', { enum: TRAINING_STATUSES }).notNull().default('draft'),
    isPublic: boolean('is_public').notNull().default(true),
    allowComments: boolean('allow_comments').notNull().default(true),
    certificateEnabled: boolean('certificate_enabled').notNull().default(true),
    certificateTemplateId: uuid('certificate_template_id').references(
      () => certificateTemplates.id,
      { onDelete: 'set null' },
    ),
    estimatedMinutes: integer('estimated_minutes'),
    level: text('level', { enum: TRAINING_LEVELS }).notNull().default('beginner'),
    tags: text('tags').array().notNull().default([]),
    version: integer('version').notNull().default(1),
    validityDays: integer('validity_days'),
    requireAcknowledgement: boolean('require_acknowledgement').notNull().default(false),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('trainings_created_by_idx').on(table.createdBy),
    index('trainings_status_public_idx').on(table.status, table.isPublic),
  ],
);

export const trainingCategories = pgTable(
  'training_categories',
  {
    trainingId: uuid('training_id')
      .notNull()
      .references(() => trainings.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.trainingId, table.categoryId] }),
    index('training_categories_category_id_idx').on(table.categoryId),
  ],
);

export const trainingSteps = pgTable(
  'training_steps',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    trainingId: uuid('training_id')
      .notNull()
      .references(() => trainings.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    content: text('content').notNull().default(''),
    stepOrder: integer('step_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('training_steps_training_order_idx').on(table.trainingId, table.stepOrder)],
);

export const stepAttachments = pgTable(
  'step_attachments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    stepId: uuid('step_id')
      .notNull()
      .references(() => trainingSteps.id, { onDelete: 'cascade' }),
    fileName: text('file_name').notNull(),
    storageKey: text('storage_key').notNull(),
    fileUrl: text('file_url').notNull(),
    fileType: text('file_type', { enum: ATTACHMENT_TYPES }).notNull(),
    mimeType: text('mime_type').notNull(),
    fileSize: integer('file_size').notNull().default(0),
    attOrder: integer('att_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('step_attachments_step_order_idx').on(table.stepId, table.attOrder)],
);

export const trainingPermissions = pgTable(
  'training_permissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    trainingId: uuid('training_id')
      .notNull()
      .references(() => trainings.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    permission: text('permission', { enum: PERMISSION_LEVELS }).notNull().default('viewer'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('training_permissions_training_user_uidx').on(table.trainingId, table.userId),
    index('training_permissions_user_id_idx').on(table.userId),
  ],
);

export const trainingProgress = pgTable(
  'training_progress',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    trainingId: uuid('training_id')
      .notNull()
      .references(() => trainings.id, { onDelete: 'cascade' }),
    stepId: uuid('step_id')
      .notNull()
      .references(() => trainingSteps.id, { onDelete: 'cascade' }),
    completed: boolean('completed').notNull().default(false),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('training_progress_user_step_uidx').on(table.userId, table.stepId),
    index('training_progress_user_training_idx').on(table.userId, table.trainingId),
  ],
);

export const stepComments = pgTable(
  'step_comments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    trainingId: uuid('training_id')
      .notNull()
      .references(() => trainings.id, { onDelete: 'cascade' }),
    stepId: uuid('step_id')
      .notNull()
      .references(() => trainingSteps.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    parentId: uuid('parent_id').references((): AnyPgColumn => stepComments.id, {
      onDelete: 'cascade',
    }),
    content: text('content').notNull(),
    isPrivate: boolean('is_private').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('step_comments_step_created_idx').on(table.stepId, table.createdAt),
    index('step_comments_training_idx').on(table.trainingId),
    index('step_comments_parent_idx').on(table.parentId),
  ],
);

export const trainingReviews = pgTable(
  'training_reviews',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    trainingId: uuid('training_id')
      .notNull()
      .references(() => trainings.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    rating: integer('rating').notNull(),
    comment: text('comment').notNull().default(''),
    isPublic: boolean('is_public').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('training_reviews_training_user_uidx').on(table.trainingId, table.userId),
    index('training_reviews_training_idx').on(table.trainingId),
  ],
);

export const apiKeys = pgTable('api_keys', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  keyPrefix: text('key_prefix').notNull(),
  keyHash: text('key_hash').notNull().unique(),
  scopes: text('scopes')
    .array()
    .notNull()
    .default(['users:read', 'trainings:read']),
  isActive: boolean('is_active').notNull().default(true),
  createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const groups = pgTable('groups', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  description: text('description').notNull().default(''),
  managerId: text('manager_id').references(() => user.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const userGroups = pgTable(
  'user_groups',
  {
    groupId: uuid('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.groupId, table.userId] }),
    index('user_groups_user_id_idx').on(table.userId),
  ],
);

export const trainingGroupPermissions = pgTable(
  'training_group_permissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    trainingId: uuid('training_id')
      .notNull()
      .references(() => trainings.id, { onDelete: 'cascade' }),
    groupId: uuid('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    permission: text('permission', { enum: PERMISSION_LEVELS }).notNull().default('viewer'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('training_group_permissions_training_group_uidx').on(
      table.trainingId,
      table.groupId,
    ),
    index('training_group_permissions_group_id_idx').on(table.groupId),
  ],
);

export const trainingAssignments = pgTable(
  'training_assignments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    trainingId: uuid('training_id')
      .notNull()
      .references(() => trainings.id, { onDelete: 'cascade' }),
    targetType: text('target_type', { enum: ASSIGNMENT_TARGET_TYPES }).notNull(),
    targetUserId: text('target_user_id').references(() => user.id, { onDelete: 'cascade' }),
    targetGroupId: uuid('target_group_id').references(() => groups.id, { onDelete: 'cascade' }),
    isMandatory: boolean('is_mandatory').notNull().default(true),
    dueDate: timestamp('due_date', { withTimezone: true }),
    assignedBy: text('assigned_by').references(() => user.id, { onDelete: 'set null' }),
    notes: text('notes').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('training_assignments_training_idx').on(table.trainingId),
    index('training_assignments_user_idx').on(table.targetUserId),
    index('training_assignments_group_idx').on(table.targetGroupId),
    index('training_assignments_due_date_idx').on(table.dueDate),
  ],
);

export const quizzes = pgTable(
  'quizzes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    trainingId: uuid('training_id')
      .notNull()
      .references(() => trainings.id, { onDelete: 'cascade' }),
    afterStepId: uuid('after_step_id').references(() => trainingSteps.id, {
      onDelete: 'set null',
    }),
    quizOrder: integer('quiz_order').notNull().default(0),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    passingScore: integer('passing_score').notNull().default(70),
    maxAttempts: integer('max_attempts'),
    randomizeQuestions: boolean('randomize_questions').notNull().default(false),
    isRequired: boolean('is_required').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('quizzes_training_order_idx').on(table.trainingId, table.quizOrder)],
);

export const quizQuestions = pgTable(
  'quiz_questions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    quizId: uuid('quiz_id')
      .notNull()
      .references(() => quizzes.id, { onDelete: 'cascade' }),
    questionType: text('question_type', { enum: QUIZ_QUESTION_TYPES }).notNull(),
    prompt: text('prompt').notNull(),
    points: integer('points').notNull().default(1),
    questionOrder: integer('question_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('quiz_questions_quiz_order_idx').on(table.quizId, table.questionOrder)],
);

export const quizOptions = pgTable(
  'quiz_options',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    questionId: uuid('question_id')
      .notNull()
      .references(() => quizQuestions.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    isCorrect: boolean('is_correct').notNull().default(false),
    optionOrder: integer('option_order').notNull().default(0),
  },
  (table) => [index('quiz_options_question_order_idx').on(table.questionId, table.optionOrder)],
);

export const quizAttempts = pgTable(
  'quiz_attempts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    quizId: uuid('quiz_id')
      .notNull()
      .references(() => quizzes.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    attemptNumber: integer('attempt_number').notNull().default(1),
    score: integer('score').notNull().default(0),
    maxScore: integer('max_score').notNull().default(0),
    percentage: integer('percentage').notNull().default(0),
    passed: boolean('passed').notNull().default(false),
    status: text('status', { enum: QUIZ_ATTEMPT_STATUSES }).notNull().default('graded'),
    answersJson: jsonb('answers_json').notNull().default([]),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull().defaultNow(),
    reviewedBy: text('reviewed_by').references(() => user.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  },
  (table) => [
    index('quiz_attempts_quiz_user_idx').on(table.quizId, table.userId),
    index('quiz_attempts_status_idx').on(table.status),
  ],
);

export const certificates = pgTable(
  'certificates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: text('code').notNull().unique(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    trainingId: uuid('training_id')
      .notNull()
      .references(() => trainings.id, { onDelete: 'cascade' }),
    quizAttemptId: uuid('quiz_attempt_id').references(() => quizAttempts.id, {
      onDelete: 'set null',
    }),
    templateId: uuid('template_id').references(() => certificateTemplates.id, {
      onDelete: 'set null',
    }),
    templateSnapshot: jsonb('template_snapshot'),
    estimatedMinutes: integer('estimated_minutes'),
    holderName: text('holder_name').notNull(),
    trainingTitle: text('training_title').notNull(),
    issuerName: text('issuer_name').notNull(),
    signerName: text('signer_name'),
    signerRole: text('signer_role'),
    scorePercentage: integer('score_percentage'),
    issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('certificates_user_training_uidx').on(table.userId, table.trainingId),
    index('certificates_user_id_idx').on(table.userId),
  ],
);

export const trainingVersions = pgTable(
  'training_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    trainingId: uuid('training_id')
      .notNull()
      .references(() => trainings.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull(),
    status: text('status', { enum: TRAINING_STATUSES }).notNull().default('draft'),
    changelog: text('changelog').notNull().default(''),
    snapshotJson: jsonb('snapshot_json').notNull(),
    publishedBy: text('published_by').references(() => user.id, { onDelete: 'set null' }),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('training_versions_training_ver_uidx').on(table.trainingId, table.versionNumber),
  ],
);

export const trainingAcknowledgements = pgTable(
  'training_acknowledgements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    trainingId: uuid('training_id')
      .notNull()
      .references(() => trainings.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull().default(1),
    ipAddress: text('ip_address'),
    acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('training_ack_training_user_ver_uidx').on(
      table.trainingId,
      table.userId,
      table.versionNumber,
    ),
    index('training_ack_user_idx').on(table.userId),
  ],
);

export const learningPaths = pgTable('learning_paths', {
  id: uuid('id').defaultRandom().primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  coverUrl: text('cover_url'),
  status: text('status', { enum: TRAINING_STATUSES }).notNull().default('published'),
  isPublic: boolean('is_public').notNull().default(true),
  enforceOrder: boolean('enforce_order').notNull().default(true),
  estimatedMinutes: integer('estimated_minutes'),
  createdBy: text('created_by')
    .notNull()
    .references(() => user.id, { onDelete: 'restrict' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const learningPathItems = pgTable(
  'learning_path_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    pathId: uuid('path_id')
      .notNull()
      .references(() => learningPaths.id, { onDelete: 'cascade' }),
    trainingId: uuid('training_id')
      .notNull()
      .references(() => trainings.id, { onDelete: 'cascade' }),
    itemOrder: integer('item_order').notNull().default(0),
    isRequired: boolean('is_required').notNull().default(true),
  },
  (table) => [
    uniqueIndex('learning_path_items_path_training_uidx').on(table.pathId, table.trainingId),
    index('learning_path_items_path_order_idx').on(table.pathId, table.itemOrder),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    type: text('type').notNull().default('info'),
    title: text('title').notNull(),
    message: text('message').notNull().default(''),
    linkPath: text('link_path'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('notifications_user_read_idx').on(table.userId, table.isRead, table.createdAt),
  ],
);

export const webhooks = pgTable('webhooks', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  url: text('url').notNull(),
  secret: text('secret').notNull(),
  events: text('events').array().notNull().default([]),
  isActive: boolean('is_active').notNull().default(true),
  createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
  lastTriggeredAt: timestamp('last_triggered_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const STEP_QUESTION_STATUSES = ['pending', 'answered'] as const;
export type StepQuestionStatus = (typeof STEP_QUESTION_STATUSES)[number];

export const stepQuestions = pgTable(
  'step_questions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    trainingId: uuid('training_id')
      .notNull()
      .references(() => trainings.id, { onDelete: 'cascade' }),
    stepId: uuid('step_id')
      .notNull()
      .references(() => trainingSteps.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    subject: text('subject').notNull(),
    body: text('body').notNull(),
    isPrivate: boolean('is_private').notNull().default(false),
    status: text('status', { enum: STEP_QUESTION_STATUSES }).notNull().default('pending'),
    answer: text('answer'),
    answeredBy: text('answered_by').references(() => user.id, { onDelete: 'set null' }),
    answeredAt: timestamp('answered_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('step_questions_step_created_idx').on(table.stepId, table.createdAt),
    index('step_questions_user_status_idx').on(table.userId, table.status),
    index('step_questions_training_status_idx').on(table.trainingId, table.status),
  ],
);

export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull().unique(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('push_subscriptions_user_idx').on(table.userId)],
);


// ==================== ENTERPRISE AI MODULE ====================

export const AI_PROVIDER_TYPES = [
  'anthropic',
  'openai',
  'gemini',
  'openai_compatible',
] as const;
export type AiProviderType = (typeof AI_PROVIDER_TYPES)[number];

export const AI_MANAGER_SCOPES = ['managed_groups', 'global'] as const;
export type AiManagerScope = (typeof AI_MANAGER_SCOPES)[number];

export const AI_OVERRIDE_MODES = ['allow', 'deny'] as const;
export type AiOverrideMode = (typeof AI_OVERRIDE_MODES)[number];

export const AI_AUDIT_STATUSES = [
  'success',
  'error',
  'blocked',
  'quota_exceeded',
] as const;
export type AiAuditStatus = (typeof AI_AUDIT_STATUSES)[number];

export const aiProviders = pgTable('ai_providers', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  providerType: text('provider_type').$type<AiProviderType>().notNull(),
  model: text('model').notNull(),
  baseUrl: text('base_url'),
  encryptedApiKey: text('encrypted_api_key'),
  apiKeyLast4: text('api_key_last4'),
  customHeadersJson: jsonb('custom_headers_json').$type<Record<string, string> | null>(),
  maxTokens: integer('max_tokens').notNull().default(1024),
  temperature: real('temperature').notNull().default(0.2),
  isActive: boolean('is_active').notNull().default(false),
  createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const aiSettings = pgTable('ai_settings', {
  id: integer('id').primaryKey().default(1),
  isEnabled: boolean('is_enabled').notNull().default(false),
  activeProviderId: uuid('active_provider_id').references(() => aiProviders.id, {
    onDelete: 'set null',
  }),
  allowedRoles: text('allowed_roles')
    .array()
    .notNull()
    .default(['admin', 'manager', 'creator', 'user']),
  allowedGroupIds: text('allowed_group_ids').array().notNull().default([]),
  allowTrainingQa: boolean('allow_training_qa').notNull().default(true),
  allowSelfAnalytics: boolean('allow_self_analytics').notNull().default(true),
  allowTeamAnalytics: boolean('allow_team_analytics').notNull().default(true),
  managerScope: text('manager_scope').$type<AiManagerScope>().notNull().default('managed_groups'),
  dailyMessageLimit: integer('daily_message_limit').notNull().default(50),
  monthlyTokenLimit: integer('monthly_token_limit').notNull().default(500000),
  systemInstructions: text('system_instructions').notNull().default(''),
  lastIndexedAt: timestamp('last_indexed_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const aiUserOverrides = pgTable('ai_user_overrides', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  mode: text('mode').$type<AiOverrideMode>().notNull(),
  dailyMessageLimitOverride: integer('daily_message_limit_override'),
  reason: text('reason').notNull().default(''),
  updatedBy: text('updated_by').references(() => user.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const aiConversations = pgTable(
  'ai_conversations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_ai_conversations_user').on(table.userId, table.updatedAt)],
);

export const aiMessages = pgTable(
  'ai_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => aiConversations.id, { onDelete: 'cascade' }),
    role: text('role').$type<'user' | 'assistant'>().notNull(),
    content: text('content').notNull(),
    citationsJson: jsonb('citations_json').notNull().default([]),
    providerName: text('provider_name'),
    model: text('model'),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_ai_messages_conv').on(table.conversationId, table.createdAt)],
);

export const aiAuditLogs = pgTable(
  'ai_audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    conversationId: uuid('conversation_id'),
    providerId: uuid('provider_id'),
    providerName: text('provider_name').notNull().default(''),
    model: text('model').notNull().default(''),
    status: text('status').$type<AiAuditStatus>().notNull(),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    latencyMs: integer('latency_ms').notNull().default(0),
    consultedTrainingIds: text('consulted_training_ids').array().notNull().default([]),
    toolsUsed: text('tools_used').array().notNull().default([]),
    errorCode: text('error_code'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_ai_audit_created').on(table.createdAt),
    index('idx_ai_audit_user_created').on(table.userId, table.createdAt),
  ],
);

export const aiKnowledgeChunks = pgTable(
  'ai_knowledge_chunks',
  {
    stepId: uuid('step_id')
      .primaryKey()
      .references(() => trainingSteps.id, { onDelete: 'cascade' }),
    trainingId: uuid('training_id')
      .notNull()
      .references(() => trainings.id, { onDelete: 'cascade' }),
    trainingTitle: text('training_title').notNull(),
    stepTitle: text('step_title').notNull(),
    stepOrder: integer('step_order').notNull().default(0),
    plainText: text('plain_text').notNull().default(''),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_ai_knowledge_training').on(table.trainingId)],
);
