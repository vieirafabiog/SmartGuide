import { createHmac } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Database } from '../../db/index.js';
import { webhooks, type WebhookEvent } from '../../db/schema/index.js';
import { assertSafeWebhookUrl } from '../../security/ssrf.js';

/**
 * Dispatches HMAC-SHA256 signed webhook events asynchronously (fire-and-forget, never blocks API).
 */
export async function dispatchWebhookEvent(
  db: Database,
  event: WebhookEvent,
  payload: Record<string, unknown>,
): Promise<void> {
  try {
    const activeHooks = await db
      .select()
      .from(webhooks)
      .where(eq(webhooks.isActive, true));

    const matching = activeHooks.filter((h) => h.events.includes(event));
    if (matching.length === 0) return;

    const bodyStr = JSON.stringify({
      event,
      timestamp: new Date().toISOString(),
      data: payload,
    });

    for (const hook of matching) {
      try {
        await assertSafeWebhookUrl(hook.url);
      } catch {
        continue;
      }
      const signature = createHmac('sha256', hook.secret).update(bodyStr).digest('hex');
      fetch(hook.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-SmartGuide-Event': event,
          'X-SmartGuide-Signature': `sha256=${signature}`,
        },
        body: bodyStr,
        signal: AbortSignal.timeout(5000),
      })
        .then(async () => {
          await db
            .update(webhooks)
            .set({ lastTriggeredAt: new Date() })
            .where(eq(webhooks.id, hook.id));
        })
        .catch(() => {
          // Ignore individual webhook endpoint errors
        });
    }
  } catch {
    // Non-fatal
  }
}
