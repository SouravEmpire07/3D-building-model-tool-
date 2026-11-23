import type { ActionResult } from '@/types/office';

/**
 * Awaits a server action from a client component. A server action can throw on
 * the client side (network drop, a deploy that replaced the action's id); that
 * must not leave a form stuck on "Saving", so it becomes an ordinary failure.
 */
export async function safeAction<T>(call: Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await call;
  } catch {
    return { ok: false, error: 'Could not reach the server. Check your connection and try again.' };
  }
}
