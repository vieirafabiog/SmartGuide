import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { AppEnv } from '../config/env.js';
import type { Database } from '../db/index.js';
import { instanceSettings } from '../db/schema/index.js';
import type { AuthInstance } from './auth.js';

function buildWebRequest(request: FastifyRequest): Request {
  const protocol = request.protocol || 'http';
  const host = request.headers.host || 'localhost';
  const url = new URL(request.url, `${protocol}://${host}`);

  const headers = new Headers();
  for (const [key, value] of Object.entries(request.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        headers.append(key, item);
      }
    } else {
      headers.set(key, value);
    }
  }

  const method = request.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  let body: RequestInit['body'];

  if (hasBody && request.body !== undefined && request.body !== null) {
    if (typeof request.body === 'string' || request.body instanceof Uint8Array) {
      body = request.body as RequestInit['body'];
    } else {
      body = JSON.stringify(request.body);
      if (!headers.has('content-type')) {
        headers.set('content-type', 'application/json');
      }
    }
  }

  return new Request(url.toString(), {
    method,
    headers,
    ...(body !== undefined ? { body } : {}),
  });
}

async function forwardAuthResponse(
  response: Response,
  reply: FastifyReply,
): Promise<void> {
  reply.status(response.status);

  const setCookies =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [];

  response.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') return;
    reply.header(key, value);
  });

  if (setCookies.length > 0) {
    reply.header('set-cookie', setCookies);
  } else {
    const fallbackCookie = response.headers.get('set-cookie');
    if (fallbackCookie) {
      reply.header('set-cookie', fallbackCookie);
    }
  }

  if (response.status === 204 || response.status === 304 || !response.body) {
    await reply.send();
    return;
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  await reply.send(buffer);
}

/**
 * Mounts Better Auth's Web Standard fetch handler on Fastify under `/api/auth/*`,
 * dynamically enforcing `instance_settings.allow_public_signup` on email sign-up requests.
 */
export function registerBetterAuthRoutes(
  app: FastifyInstance,
  auth: AuthInstance,
  options?: { db?: Database; env?: AppEnv },
): void {
  const handler = async (request: FastifyRequest, reply: FastifyReply) => {
    const pathname = request.url.split('?')[0] ?? '';
    if (request.method.toUpperCase() === 'POST' && pathname.startsWith('/api/auth/sign-up')) {
      let allowPublicSignup = options?.env?.AUTH_ALLOW_PUBLIC_SIGNUP ?? false;
      if (options?.db) {
        try {
          const rows = await options.db
            .select({ allowPublicSignup: instanceSettings.allowPublicSignup })
            .from(instanceSettings)
            .where(eq(instanceSettings.id, 1))
            .limit(1);
          if (rows[0] !== undefined) {
            allowPublicSignup = rows[0].allowPublicSignup;
          }
        } catch {
          // Fall back to env default if settings lookup fails
        }
      }

      if (!allowPublicSignup) {
        return reply.code(403).send({
          errorCode: 'SIGNUP_DISABLED',
          message: 'Public signup is disabled for this instance',
        });
      }
    }

    const webRequest = buildWebRequest(request);
    const response = await auth.handler(webRequest);
    await forwardAuthResponse(response, reply);
  };

  app.route({
    method: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'],
    url: '/api/auth/*',
    handler,
  });
}
