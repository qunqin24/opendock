import { hasDatabase } from '@opendock/db';
import { headers } from 'next/headers';
import { authenticateApiKey } from './api-keys';
import { currentUser, userById, type SessionUser } from './auth/session';

export const json = (data: unknown, init?: number | ResponseInit) =>
  Response.json(data, typeof init === 'number' ? { status: init } : init);

export const fail = (status: number, error: string) => Response.json({ error }, { status });

/**
 * Guard for admin endpoints: a configured database and a signed-in admin.
 * Returns the user, or the error response to send. Until a first-login
 * password is changed, only routes that pass `allowPasswordChange` (change
 * password, who am I, own sessions) answer.
 */
export async function requireAdmin({
  allowKey = true,
  allowPasswordChange = false,
}: { allowKey?: boolean; allowPasswordChange?: boolean } = {}): Promise<SessionUser | Response> {
  if (!hasDatabase()) return fail(503, 'The database is not configured.');
  const user = await currentUser();
  if (user) {
    if (user.role !== 'admin') return fail(403, 'Admins only.');
    if (user.mustChangePassword && !allowPasswordChange) return fail(403, 'Change your password first.');
    return user;
  }
  // No session: an API key with the admin scope acts as the admin who created it
  // (the CLI, scripts, agents). Key, session and password management stay
  // session-only so a key cannot extend itself.
  const authorization = (await headers()).get('authorization');
  if (!authorization) return fail(401, 'Sign in required.');
  if (!allowKey) return fail(403, 'This needs a signed-in admin, not an API key.');
  const actor = await authenticateApiKey(authorization, 'admin');
  if (actor instanceof Response) return actor;
  const owner = actor.userId ? await userById(actor.userId) : null;
  if (!owner || owner.role !== 'admin') return fail(403, 'The admin who created this key no longer exists.');
  if (owner.mustChangePassword) return fail(403, 'Change your password first.');
  return owner;
}

/** Parses a JSON body, or null when it is not valid JSON. */
export async function body<T>(req: Request): Promise<T | null> {
  try {
    return (await req.json()) as T;
  } catch {
    return null;
  }
}

/** Client address for rate limiting only; never stored. */
export const clientKey = (req: Request) =>
  req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
