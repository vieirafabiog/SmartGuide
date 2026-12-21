import { betterAuth } from 'better-auth';
import { APIError } from 'better-auth/api';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { bearer } from 'better-auth/plugins';
import { eq } from 'drizzle-orm';
import type { AppEnv } from '../config/env.js';
import type { Database } from '../db/index.js';
import * as schema from '../db/schema/index.js';

export interface AuthProvidersStatus {
  emailPassword: boolean;
  google: boolean;
  microsoft: boolean;
}

/**
 * Returns safe boolean flags indicating which authentication providers are active.
 * Never exposes OAuth credentials or secrets.
 */
export function getEnabledAuthProviders(env: AppEnv): AuthProvidersStatus {
  return {
    emailPassword: env.AUTH_ALLOW_EMAIL_PASSWORD,
    google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    microsoft: Boolean(env.MICROSOFT_CLIENT_ID && env.MICROSOFT_CLIENT_SECRET),
  };
}

/**
 * Creates the Better Auth instance backed by Drizzle PostgreSQL,
 * single-tenant custom fields (`role`, `isActive`, `preferredLocale`),
 * conditional Google & Microsoft Entra ID OAuth providers,
 * signup gating, secure cookie defaults, and Bearer token support for mobile.
 */
export function createAuth(db: Database, env: AppEnv) {
  const isHttps = env.BETTER_AUTH_URL.startsWith('https://');
  const mobileOrigin = `${env.MOBILE_APP_SCHEME}://`;

  const socialProviders: {
    google?: {
      clientId: string;
      clientSecret: string;
      prompt: 'select_account';
    };
    microsoft?: {
      clientId: string;
      clientSecret: string;
      tenantId: string;
      prompt: 'select_account';
      mapProfileToUser: (profile: Record<string, unknown>) => {
        email?: string;
        emailVerified: boolean;
        name?: string;
      };
    };
  } = {};

  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
    socialProviders.google = {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      prompt: 'select_account',
    };
  }

  if (env.MICROSOFT_CLIENT_ID && env.MICROSOFT_CLIENT_SECRET) {
    socialProviders.microsoft = {
      clientId: env.MICROSOFT_CLIENT_ID,
      clientSecret: env.MICROSOFT_CLIENT_SECRET,
      tenantId: env.MICROSOFT_TENANT_ID,
      prompt: 'select_account',
      mapProfileToUser: (profile) => {
        const record = profile as Record<string, unknown>;
        const resolvedEmail =
          (typeof record.email === 'string' && record.email.trim()) ||
          (typeof record.preferred_username === 'string' && record.preferred_username.trim()) ||
          (typeof record.upn === 'string' && record.upn.trim()) ||
          undefined;
        return {
          ...(resolvedEmail ? { email: resolvedEmail.toLowerCase() } : {}),
          emailVerified: true,
          ...(typeof record.name === 'string' && record.name.trim()
            ? { name: record.name.trim() }
            : {}),
        };
      },
    };
  }

  return betterAuth({
    appName: env.INSTANCE_NAME,
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [...env.CORS_ORIGINS, mobileOrigin],
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema,
    }),
    emailAndPassword: {
      enabled: env.AUTH_ALLOW_EMAIL_PASSWORD,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      // Signup gating is enforced dynamically per-request via instance_settings.allow_public_signup
      disableSignUp: false,
    },
    socialProviders,
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ['google', 'microsoft'],
        allowDifferentEmails: false,
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (u) => {
            const [settings] = await db
              .select({ allowPublicSignup: schema.instanceSettings.allowPublicSignup })
              .from(schema.instanceSettings)
              .where(eq(schema.instanceSettings.id, 1))
              .limit(1);
            if (settings && settings.allowPublicSignup === false) {
              throw new APIError('FORBIDDEN', {
                message: 'PUBLIC_SIGNUP_DISABLED',
              });
            }
            return { data: u };
          },
        },
      },
      account: {
        create: {
          before: async (acc) => {
            if (acc.providerId !== 'credential' && acc.userId) {
              const [u] = await db
                .select({ allowOauth: schema.user.allowOauth })
                .from(schema.user)
                .where(eq(schema.user.id, acc.userId))
                .limit(1);
              if (u && u.allowOauth === false) {
                throw new APIError('FORBIDDEN', {
                  message: 'OAUTH_DISABLED_FOR_USER',
                });
              }
            }
            return { data: acc };
          },
        },
      },
    },
    user: {
      additionalFields: {
        role: {
          type: 'string',
          required: false,
          defaultValue: 'user',
          input: false,
        },
        isActive: {
          type: 'boolean',
          required: false,
          defaultValue: true,
          input: false,
        },
        allowOauth: {
          type: 'boolean',
          required: false,
          defaultValue: true,
          input: false,
        },
        preferredLocale: {
          type: 'string',
          required: false,
          defaultValue: env.APP_DEFAULT_LOCALE,
          input: true,
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      cookieCache: {
        enabled: false,
      },
    },
    advanced: {
      useSecureCookies: env.NODE_ENV === 'production' && isHttps,
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
      },
    },
    plugins: [bearer()],
  });
}

export type AuthInstance = ReturnType<typeof createAuth>;

