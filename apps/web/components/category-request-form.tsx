'use client';

import { Check, CircleAlert, Clock, LoaderCircle, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { CatIcon, STROKE } from '@/components/icons';
import { Link } from '@/i18n/navigation';
import { localePrefix, type Locale } from '@/i18n/routing';
import { hasChineseContent } from '@/lib/localize';
import { CATEGORY_I18N } from '@/lib/category-i18n';

type CategoryOption = { id: string; label: string; icon: string };
type ApiCategory = { id: string; label: string; labelZh?: string; icon: string } | null;
type Resolved = { name: string; slug: string; title: string; category: ApiCategory };
type Result = { id: string; status: 'accepted' | 'rejected' | 'review'; plugin: Resolved; requested: ApiCategory };

const REASON_MIN = 20;
const REASON_MAX = 1000;

/** English API errors → message keys, so the form speaks the page's language. */
const ERRORS: Record<string, string> = {
  'Paste the URL of a plugin page on OpenDock.': 'badUrl',
  'Unknown category.': 'unknownCategory',
  'The plugin is already in that category.': 'sameCategory',
  [`Explain the change in ${REASON_MIN} to ${REASON_MAX} characters.`]: 'reasonLength',
  'This plugin already has a request waiting for review.': 'pending',
  'Too many requests for this plugin today. Try again tomorrow.': 'pluginLimit',
  'Too many requests. Try again in an hour.': 'rateLimited',
  'Category requests are not available right now.': 'unavailable',
};

const field =
  'w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-[15px] outline-none transition-colors placeholder:text-[var(--faint)] focus-visible:border-[var(--fg)]';

export function CategoryRequestForm({ categories, initialSlug }: { categories: CategoryOption[]; initialSlug: string | null }) {
  const t = useTranslations('categoryRequest');
  const locale = useLocale() as Locale;
  const ids = { url: useId(), category: useId(), reason: useId() };
  const [url, setUrl] = useState('');
  const [resolved, setResolved] = useState<Resolved | null>(null);
  const [lookup, setLookup] = useState<'idle' | 'loading' | 'missing'>('idle');
  const [category, setCategory] = useState('');
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  // The page URL depends on where the site runs, so build it in the browser.
  useEffect(() => {
    if (initialSlug) setUrl(`${window.location.origin}${localePrefix(locale)}/plugins/${initialSlug}`);
  }, [initialSlug, locale]);

  useEffect(() => {
    const value = url.trim();
    setResolved(null);
    if (!value) return setLookup('idle');
    setLookup('loading');
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/category-requests/resolve?url=${encodeURIComponent(value)}`, { signal: controller.signal });
        if (!res.ok) return setLookup('missing');
        setResolved(await res.json());
        setLookup('idle');
      } catch {
        if (!controller.signal.aborted) setLookup('missing');
      }
    }, 350);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [url]);

  const options = categories.filter((c) => c.id !== resolved?.category?.id);
  const reasonOk = reason.trim().length >= REASON_MIN && reason.trim().length <= REASON_MAX;
  const ready = Boolean(resolved && category && reasonOk) && !sending;
  const catName = (c: ApiCategory) =>
    c ? (CATEGORY_I18N[locale]?.[c.id]?.label ?? (hasChineseContent(locale) ? (c.labelZh ?? c.label) : c.label)) : '';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch('/api/category-requests', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: url.trim(), category, reason: reason.trim() }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const key = data?.error ? ERRORS[data.error] : undefined;
        setError(key ? t(`errors.${key}` as Parameters<typeof t>[0]) : t('errors.generic'));
        return;
      }
      setResult(data as Result);
    } catch {
      setError(t('errors.network'));
    } finally {
      setSending(false);
    }
  }

  if (result) {
    const Icon = { accepted: Check, rejected: X, review: Clock }[result.status];
    return (
      <section aria-live="polite" className="mt-10 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6 sm:p-8">
        <p className="flex items-center gap-2 text-[20px] font-semibold tracking-[-0.02em]">
          <Icon aria-hidden strokeWidth={STROKE + 0.5} className="size-5" />
          {t(`result.${result.status}.title`)}
        </p>
        <p className="mt-3 text-[var(--muted)]">
          {t(`result.${result.status}.body`, { plugin: result.plugin.title, category: catName(result.requested) })}
        </p>
        <div className="mt-6 flex flex-wrap gap-3 text-[14px]">
          <Link href={`/plugins/${result.plugin.slug}`} className="rounded-full bg-[var(--fg)] px-4 py-2 font-medium text-[var(--bg)]">
            {t('result.viewPlugin')}
          </Link>
          <button
            type="button"
            onClick={() => {
              setResult(null);
              setReason('');
              setCategory('');
            }}
            className="rounded-full border border-[var(--line)] px-4 py-2 font-medium hover:bg-[var(--card-hover)]"
          >
            {t('result.another')}
          </button>
        </div>
      </section>
    );
  }

  return (
    <form onSubmit={submit} className="mt-10 grid gap-7" noValidate>
      <div>
        <label htmlFor={ids.url} className="text-[15px] font-medium">{t('url')}</label>
        <input
          id={ids.url}
          type="url"
          inputMode="url"
          autoComplete="off"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={t('urlPlaceholder')}
          className={`${field} mt-2 font-[family-name:var(--font-site-mono)] text-[14px]`}
          aria-describedby={`${ids.url}-status`}
        />
        <p id={`${ids.url}-status`} className="mt-2 flex min-h-5 items-center gap-1.5 text-[14px] text-[var(--muted)]" aria-live="polite">
          {lookup === 'loading' && <LoaderCircle aria-hidden className="size-4 animate-spin" />}
          {lookup === 'missing' && (
            <>
              <CircleAlert aria-hidden strokeWidth={STROKE} className="size-4" /> {t('errors.badUrl')}
            </>
          )}
          {resolved && (
            <>
              <span className="font-medium text-[var(--fg)]">{resolved.title}</span>
              <span aria-hidden>·</span>
              {t('currentlyIn')}
              {resolved.category && (
                <span className="inline-flex items-center gap-1 text-[var(--fg)]">
                  <CatIcon name={resolved.category.icon} /> {catName(resolved.category)}
                </span>
              )}
            </>
          )}
          {lookup === 'idle' && !resolved && t('urlHint')}
        </p>
      </div>

      <div>
        <label htmlFor={ids.category} className="text-[15px] font-medium">{t('category')}</label>
        <select
          id={ids.category}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          disabled={!resolved}
          className={`${field} mt-2 appearance-none bg-[length:16px] bg-[right_0.9rem_center] bg-no-repeat pr-10 disabled:opacity-50`}
          style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%238a8a8a' stroke-width='1.5'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }}
        >
          <option value="">{t('categoryPlaceholder')}</option>
          {options.map((c) => (
            <option key={c.id} value={c.id}>{c.label}</option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor={ids.reason} className="text-[15px] font-medium">{t('reason')}</label>
        <textarea
          id={ids.reason}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={6}
          maxLength={REASON_MAX}
          placeholder={t('reasonPlaceholder')}
          className={`${field} mt-2 resize-y leading-relaxed`}
          aria-describedby={`${ids.reason}-hint`}
        />
        <p id={`${ids.reason}-hint`} className="mt-2 flex justify-between gap-4 text-[13px] text-[var(--faint)]">
          <span>{t('reasonHint')}</span>
          <span className="tabular-nums">{reason.trim().length} / {REASON_MAX}</span>
        </p>
      </div>

      {error && (
        <p role="alert" className="flex items-center gap-2 rounded-xl border border-[var(--fg)] px-4 py-3 text-[14px]">
          <CircleAlert aria-hidden strokeWidth={STROKE} className="size-4 shrink-0" /> {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={!ready}
          data-umami-event="category-request"
          className="inline-flex items-center gap-2 rounded-full bg-[var(--fg)] px-5 py-2.5 text-[15px] font-medium text-[var(--bg)] disabled:opacity-40"
        >
          {sending && <LoaderCircle aria-hidden className="size-4 animate-spin" />}
          {sending ? t('sending') : t('submit')}
        </button>
        <p className="text-[13px] text-[var(--faint)]">{t('privacy')}</p>
      </div>
    </form>
  );
}
