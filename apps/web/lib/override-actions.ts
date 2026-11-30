/**
 * Curation actions on many plugins at once, shared by the admin
 * (/api/admin/overrides/bulk) and the external API (/api/v1/review).
 * A value equal to the snapshot's own is stored as null ("use the data"),
 * except with `explicit`, which a review decision uses so the plugin leaves
 * the queue even when the reviewer keeps the current category. Override
 * rows left with nothing in them are removed.
 */
import { auditLog, getDb, pluginOverrides } from '@opendock/db';
import { and, inArray, isNull } from 'drizzle-orm';
import { getAnyPlugin, getBasePlugin, getCategory } from './data';
import { reloadOverrides } from './overrides';

export const BULK_ACTIONS = ['feature', 'unfeature', 'block', 'unblock', 'category', 'reset', 'confirm-plugin', 'exclude-plugin'] as const;
export type BulkAction = (typeof BULK_ACTIONS)[number];
export const MAX_NAMES = 500;

export type ActionError = { status: number; error: string };

export function checkNames(input: unknown): string[] | ActionError {
  const names = Array.isArray(input)
    ? [...new Set(input.filter((n): n is string => typeof n === 'string').map((n) => n.trim()).filter(Boolean))]
    : [];
  if (names.length === 0 || names.length > MAX_NAMES) return { status: 400, error: `Select between 1 and ${MAX_NAMES} plugins.` };
  if (names.some((n) => !getAnyPlugin(n))) return { status: 404, error: 'No such plugin.' };
  return names;
}

export async function applyBulk(opts: {
  names: string[];
  action: BulkAction;
  category?: string | null;
  explicit?: boolean;
  userId: string | null;
  /** Audit detail, e.g. `{ apiKey: 'my agent' }`. */
  via?: Record<string, string>;
}): Promise<ActionError | null> {
  const { names, action, explicit = false, userId, via } = opts;
  const category = opts.category ?? null;
  if (!BULK_ACTIONS.includes(action)) return { status: 400, error: 'Unknown action.' };
  if (action === 'category' && (!category || !getCategory(category))) return { status: 400, error: 'Unknown category.' };

  const db = getDb();
  await db.transaction(async (tx) => {
    if (action === 'reset') {
      await tx.delete(pluginOverrides).where(inArray(pluginOverrides.packageName, names));
      return;
    }
    const now = new Date();
    for (const name of names) {
      const base = getBasePlugin(name) ?? getAnyPlugin(name)!;
      const set =
        action === 'category'
          ? { category: !explicit && category === base.category ? null : category }
          : action === 'feature' || action === 'unfeature'
            ? { featured: (action === 'feature') === base.featured ? null : action === 'feature' }
            : action === 'confirm-plugin' || action === 'exclude-plugin'
              ? { isPlugin: action === 'confirm-plugin' }
              : { blocked: action === 'block' ? true : null };
      await tx
        .insert(pluginOverrides)
        .values({ packageName: name, ...set, updatedAt: now, updatedBy: userId })
        .onConflictDoUpdate({ target: pluginOverrides.packageName, set: { ...set, updatedAt: now, updatedBy: userId } });
    }
    // Drop rows that no longer override anything.
    await tx
      .delete(pluginOverrides)
      .where(
        and(
          inArray(pluginOverrides.packageName, names),
          isNull(pluginOverrides.category),
          isNull(pluginOverrides.featured),
          isNull(pluginOverrides.blocked),
          isNull(pluginOverrides.isPlugin),
          isNull(pluginOverrides.title),
          isNull(pluginOverrides.descriptionZh),
          isNull(pluginOverrides.note),
        ),
      );
  });
  await db.insert(auditLog).values({
    userId,
    action: 'override.bulk',
    target: `${names.length} plugins`,
    detail: { action, category: action === 'category' ? category : undefined, names, ...via },
  });
  await reloadOverrides();
  return null;
}
