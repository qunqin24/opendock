'use client';

import { Check, CircleAlert, Clock, LoaderCircle, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { STROKE } from '@/components/icons';
import { Link } from '@/i18n/navigation';

type Result =
  | { status: 'listed'; slug: string; title: string }
  | { id: string; status: 'accepted' | 'rejected' | 'review'; slug: string; title: string; reason?: 'deprecated' | 'not-a-plugin' };

/** English API errors → message keys, so the form speaks the page's language. */
const ERRORS: Record<string, string> = {
  'Enter an npm package name.': 'badName',
  'There is no such package on npm.': 'notFound',
  'This package is already waiting for review.': 'pending',
  'This package was reviewed and is not listed.': 'hidden',
  'Could not reach npm. Try again later.': 'npmDown',
  'Too many requests. Try again in an hour.': 'rateLimited',
  'Submissions are not available right now.': 'unavailable',
};

const field =
  'w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-[15px] outline-none transition-colors placeholder:text-[var(--faint)] focus-visible:border-[var(--fg)]';

export function SubmitForm() {
  const t = useTranslations('submit');
  const id = useId();
  const [name, setName] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch('/api/submissions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ package: name.trim() }),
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
    const kind = result.status === 'rejected' && 'reason' in result && result.reason === 'deprecated' ? 'deprecated' : result.status;
    const Icon = { listed: Check, accepted: Check, rejected: X, deprecated: X, review: Clock }[kind];
    const linked = result.status === 'listed' || result.status === 'accepted';
    return (
      <section aria-live="polite" className="mt-10 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6 sm:p-8">
        <p className="flex items-center gap-2 text-[20px] font-semibold tracking-[-0.02em]">
          <Icon aria-hidden strokeWidth={STROKE + 0.5} className="size-5" />
          {t(`result.${kind}.title`)}
        </p>
        <p className="mt-3 text-[var(--muted)]">{t(`result.${kind}.body`, { plugin: result.title })}</p>
        <div className="mt-6 flex flex-wrap gap-3 text-[14px]">
          {linked && (
            <Link href={`/plugins/${result.slug}`} className="rounded-full bg-[var(--fg)] px-4 py-2 font-medium text-[var(--bg)]">
              {t('result.view')}
            </Link>
          )}
          <button
            type="button"
            onClick={() => {
              setResult(null);
              setName('');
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
    <form onSubmit={submit} className="mt-10 grid gap-6" noValidate>
      <div>
        <label htmlFor={id} className="text-[15px] font-medium">{t('label')}</label>
        <input
          id={id}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          placeholder={t('placeholder')}
          className={`${field} mt-2 font-[family-name:var(--font-site-mono)] text-[14px]`}
          aria-describedby={`${id}-hint`}
        />
        <p id={`${id}-hint`} className="mt-2 text-[13px] text-[var(--faint)]">{t('hint')}</p>
      </div>

      {error && (
        <p role="alert" className="flex items-center gap-2 rounded-xl border border-[var(--fg)] px-4 py-3 text-[14px]">
          <CircleAlert aria-hidden strokeWidth={STROKE} className="size-4 shrink-0" /> {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={!name.trim() || sending}
          data-umami-event="plugin-submit"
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
