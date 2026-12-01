'use client';

import { Check, CircleAlert, LoaderCircle } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { STROKE } from '@/components/icons';
import { Link } from '@/i18n/navigation';
import { localePrefix, type Locale } from '@/i18n/routing';

const FIELDS = ['downloads', 'stars', 'version', 'description', 'category', 'author', 'not-plugin', 'other'] as const;
type Field = (typeof FIELDS)[number];
type Resolved = { name: string; slug: string; title: string };

const DETAILS_MIN = 10;
const DETAILS_MAX = 2000;

/** English API errors → message keys, so the form speaks the page's language. */
const ERRORS: Record<string, string> = {
  'Paste the URL of a plugin page on OpenDock.': 'badUrl',
  'Choose what is wrong.': 'field',
  [`Describe the problem in ${DETAILS_MIN} to ${DETAILS_MAX} characters.`]: 'detailsLength',
  'Too many reports for this plugin today. Try again tomorrow.': 'pluginLimit',
  'Too many reports. Try again in an hour.': 'rateLimited',
  'Reports are not available right now.': 'unavailable',
};

const field =
  'w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-[15px] outline-none transition-colors placeholder:text-[var(--faint)] focus-visible:border-[var(--fg)]';

/** "This plugin's data is wrong": goes to the admin's review page, no account needed. */
export function ReportForm({ initialSlug }: { initialSlug: string | null }) {
  const t = useTranslations('report');
  const locale = useLocale() as Locale;
  const ids = { url: useId(), details: useId() };
  const [url, setUrl] = useState('');
  const [resolved, setResolved] = useState<Resolved | null>(null);
  const [lookup, setLookup] = useState<'idle' | 'loading' | 'missing'>('idle');
  const [what, setWhat] = useState<Field | null>(null);
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Resolved | null>(null);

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

  const length = details.trim().length;
  const ready = Boolean(resolved && what && length >= DETAILS_MIN && length <= DETAILS_MAX) && !sending;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: url.trim(), field: what, details: details.trim() }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const key = data?.error ? ERRORS[data.error] : undefined;
        setError(key ? t(`errors.${key}` as Parameters<typeof t>[0]) : t('errors.generic'));
        return;
      }
      setDone(data.plugin as Resolved);
    } catch {
      setError(t('errors.network'));
    } finally {
      setSending(false);
    }
  }

  if (done) {
    return (
      <section aria-live="polite" className="mt-10 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6 sm:p-8">
        <p className="flex items-center gap-2 text-[20px] font-semibold tracking-[-0.02em]">
          <Check aria-hidden strokeWidth={STROKE + 0.5} className="size-5" />
          {t('result.title')}
        </p>
        <p className="mt-3 text-[var(--muted)]">{t('result.body', { plugin: done.title })}</p>
        <div className="mt-6 flex flex-wrap gap-3 text-[14px]">
          <Link href={`/plugins/${done.slug}`} className="rounded-full bg-[var(--fg)] px-4 py-2 font-medium text-[var(--bg)]">
            {t('result.viewPlugin')}
          </Link>
          <button
            type="button"
            onClick={() => {
              setDone(null);
              setDetails('');
              setWhat(null);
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
          {resolved && <span className="font-medium text-[var(--fg)]">{resolved.title}</span>}
          {lookup === 'idle' && !resolved && t('urlHint')}
        </p>
      </div>

      <fieldset>
        <legend className="text-[15px] font-medium">{t('field')}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {FIELDS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={what === f}
              onClick={() => setWhat(f)}
              className={`rounded-full border px-3.5 py-1.5 text-[14px] transition-colors ${
                what === f ? 'border-[var(--fg)] bg-[var(--fg)] text-[var(--bg)]' : 'border-[var(--line)] hover:bg-[var(--card-hover)]'
              }`}
            >
              {t(`fields.${f}`)}
            </button>
          ))}
        </div>
        {what === 'category' && (
          <p className="mt-3 text-[14px] text-[var(--muted)]">
            {t('categoryTip')}{' '}
            <Link href={resolved ? `/submit?type=category&plugin=${resolved.slug}` : '/submit?type=category'} className="font-medium text-[var(--fg)] underline underline-offset-4">
              {t('categoryLink')}
            </Link>
          </p>
        )}
      </fieldset>

      <div>
        <label htmlFor={ids.details} className="text-[15px] font-medium">{t('details')}</label>
        <textarea
          id={ids.details}
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          rows={5}
          maxLength={DETAILS_MAX}
          placeholder={t('detailsPlaceholder')}
          className={`${field} mt-2 resize-y leading-relaxed`}
          aria-describedby={`${ids.details}-hint`}
        />
        <p id={`${ids.details}-hint`} className="mt-2 flex justify-between gap-4 text-[13px] text-[var(--faint)]">
          <span>{t('detailsHint')}</span>
          <span className="tabular-nums">{length} / {DETAILS_MAX}</span>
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
          data-umami-event="data-report"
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
