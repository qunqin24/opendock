import { CatIcon } from './icons';

export interface CategoryTone {
  tile: string;
  badge: string;
}

const CATEGORY_TONES: Record<string, CategoryTone> = {
  auth: {
    tile: 'bg-amber-50 text-amber-700 ring-amber-500/15 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/20',
    badge: 'bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-300',
  },
  memory: {
    tile: 'bg-violet-50 text-violet-700 ring-violet-500/15 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-400/20',
    badge: 'bg-violet-50 text-violet-600 dark:bg-violet-950 dark:text-violet-300',
  },
  mcp: {
    tile: 'bg-sky-50 text-sky-700 ring-sky-500/15 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-400/20',
    badge: 'bg-sky-50 text-sky-600 dark:bg-sky-950 dark:text-sky-300',
  },
  git: {
    tile: 'bg-orange-50 text-orange-700 ring-orange-500/15 dark:bg-orange-500/15 dark:text-orange-300 dark:ring-orange-400/20',
    badge: 'bg-orange-50 text-orange-600 dark:bg-orange-950 dark:text-orange-300',
  },
  agents: {
    tile: 'bg-indigo-50 text-indigo-700 ring-indigo-500/15 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-400/20',
    badge: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300',
  },
  tools: {
    tile: 'bg-slate-100 text-slate-700 ring-slate-500/15 dark:bg-slate-500/15 dark:text-slate-300 dark:ring-slate-400/20',
    badge: 'bg-slate-100 text-slate-600 dark:bg-slate-900 dark:text-slate-300',
  },
  lsp: {
    tile: 'bg-blue-50 text-blue-700 ring-blue-500/15 dark:bg-blue-500/15 dark:text-blue-300 dark:ring-blue-400/20',
    badge: 'bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-300',
  },
  observability: {
    tile: 'bg-emerald-50 text-emerald-700 ring-emerald-500/15 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/20',
    badge: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300',
  },
  providers: {
    tile: 'bg-cyan-50 text-cyan-700 ring-cyan-500/15 dark:bg-cyan-500/15 dark:text-cyan-300 dark:ring-cyan-400/20',
    badge: 'bg-cyan-50 text-cyan-600 dark:bg-cyan-950 dark:text-cyan-300',
  },
  notify: {
    tile: 'bg-rose-50 text-rose-700 ring-rose-500/15 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/20',
    badge: 'bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-300',
  },
  ui: {
    tile: 'bg-pink-50 text-pink-700 ring-pink-500/15 dark:bg-pink-500/15 dark:text-pink-300 dark:ring-pink-400/20',
    badge: 'bg-pink-50 text-pink-600 dark:bg-pink-950 dark:text-pink-300',
  },
  infra: {
    tile: 'bg-teal-50 text-teal-700 ring-teal-500/15 dark:bg-teal-500/15 dark:text-teal-300 dark:ring-teal-400/20',
    badge: 'bg-teal-50 text-teal-600 dark:bg-teal-950 dark:text-teal-300',
  },
  testing: {
    tile: 'bg-lime-50 text-lime-700 ring-lime-500/15 dark:bg-lime-500/15 dark:text-lime-300 dark:ring-lime-400/20',
    badge: 'bg-lime-50 text-lime-600 dark:bg-lime-950 dark:text-lime-300',
  },
};

const FALLBACK_TONE: CategoryTone = {
  tile: 'bg-zinc-100 text-zinc-700 ring-zinc-500/15 dark:bg-zinc-500/15 dark:text-zinc-300 dark:ring-zinc-400/20',
  badge: 'bg-zinc-100 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-300',
};

export const categoryTone = (categoryId: string): CategoryTone => CATEGORY_TONES[categoryId] ?? FALLBACK_TONE;

const avatarUrl = (url: string, size: number) => `${url}${url.includes('?') ? '&' : '?'}s=${size}`;

/** sm: search results · md: lists and cards · lg: the plugin page header. */
const SIZES = {
  sm: { box: 'size-9', px: 36, radius: 'rounded-lg', badge: 'size-4 rounded-[5px]', badgeIcon: 'size-[10px]', tileIcon: 'size-[18px]' },
  md: { box: 'size-10', px: 40, radius: 'rounded-lg', badge: 'size-[18px] rounded-md', badgeIcon: 'size-[11px]', tileIcon: 'size-5' },
  lg: { box: 'size-16 sm:size-[72px]', px: 72, radius: 'rounded-2xl', badge: 'size-6 rounded-lg', badgeIcon: 'size-3.5', tileIcon: 'size-8' },
} as const;

/**
 * Plugin visual mark, used everywhere a plugin is listed: GitHub owner
 * avatar with a tiny tinted category badge, falling back to a soft tinted
 * category tile when no avatar is available. `ringClass` matches the badge's
 * outline to the background it sits on.
 */
export function PluginAvatar({
  avatar,
  categoryId,
  categoryIcon,
  title,
  size = 'md',
  ringClass = 'ring-[var(--card)] group-hover:ring-[var(--card-hover)]',
}: {
  avatar: string | null;
  categoryId: string;
  categoryIcon?: string;
  title?: string;
  size?: keyof typeof SIZES;
  ringClass?: string;
}) {
  const tone = categoryTone(categoryId);
  const icon = categoryIcon ?? 'package';
  const s = SIZES[size];

  if (avatar) {
    return (
      <span className={`relative shrink-0 ${s.box}`} title={title}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={avatarUrl(avatar, s.px * 2)}
          alt=""
          width={s.px}
          height={s.px}
          // The page header's mark is above the fold.
          loading={size === 'lg' ? 'eager' : 'lazy'}
          decoding="async"
          className={`${s.box} ${s.radius} bg-[var(--pill)] object-cover ring-1 ring-black/8 dark:ring-white/10`}
        />
        <span
          className={`absolute -right-1 -bottom-1 grid place-items-center ring-2 transition-colors ${s.badge} ${ringClass} ${tone.badge}`}
        >
          <CatIcon name={icon} className={s.badgeIcon} />
        </span>
      </span>
    );
  }

  return (
    <span className={`grid shrink-0 place-items-center ring-1 ring-inset ${s.box} ${s.radius} ${tone.tile}`} title={title}>
      <CatIcon name={icon} className={s.tileIcon} />
    </span>
  );
}
