'use client';

import { Check, Copy, FileJson, Info, Terminal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useRef, useState } from 'react';
import { Link } from '@/i18n/navigation';
import type { InstallOption } from '@/lib/install';

type CopyState = 'idle' | 'copied' | 'manual';

/**
 * How to install one plugin. Keeps the command/snippet as the visual focus,
 * with a concise caption below and an optional compact compatibility note.
 */
export function InstallBox({
  options,
  note,
  title,
  market,
}: {
  options: InstallOption[];
  note: string | null;
  title?: string;
  /** `/market <name>`: the same plugin from inside OpenCode, with the OpenDock plugin. */
  market?: string | null;
}) {
  const t = useTranslations('install');
  const [active, setActive] = useState(options[0].id);
  const [copy, setCopy] = useState<CopyState>('idle');
  const codeRef = useRef<HTMLElement>(null);
  const titleId = useId();
  const option = options.find((o) => o.id === active) ?? options[0];
  const terminal = option.where === 'terminal';

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(option.code);
      setCopy('copied');
    } catch {
      const el = codeRef.current;
      if (el) {
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
      setCopy('manual');
    }
    setTimeout(() => setCopy('idle'), 2400);
  }

  const copyButton = (
    <button
      type="button"
      onClick={onCopy}
      data-umami-event="install-copy"
      data-umami-event-method={option.id}
      className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[12px] transition-colors ${
        copy === 'copied'
          ? 'bg-[var(--fg)] font-medium text-[var(--bg)]'
          : 'text-[var(--muted)] hover:bg-[var(--pill)] hover:text-[var(--fg)]'
      }`}
    >
      {copy === 'copied' ? <Check aria-hidden strokeWidth={2.2} className="size-3.5" /> : <Copy aria-hidden strokeWidth={1.75} className="size-3.5" />}
      {copy === 'copied' ? t('copied') : t('copy')}
    </button>
  );

  return (
    <section aria-labelledby={titleId} className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)]">
      <div className="flex items-center justify-between gap-3 px-4 pt-4">
        <h2 id={titleId} className="text-[15px] font-semibold">{title ?? t('title')}</h2>
        {options.length > 1 && (
          <div role="tablist" aria-label={t('method')} className="flex rounded-full bg-[var(--pill)] p-0.5 text-[12px]">
            {options.map((o) => {
              const isTerm = o.where === 'terminal';
              const isActive = o.id === active;
              return (
                <button
                  key={o.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => {
                    setActive(o.id);
                    setCopy('idle');
                  }}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition-colors ${
                    isActive ? 'bg-[var(--bg)] font-medium text-[var(--fg)] shadow-sm' : 'text-[var(--muted)] hover:text-[var(--fg)]'
                  }`}
                >
                  {isTerm ? (
                    <Terminal aria-hidden strokeWidth={1.75} className="size-3" />
                  ) : (
                    <FileJson aria-hidden strokeWidth={1.75} className="size-3" />
                  )}
                  {o.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div role="tabpanel" className="p-4 pt-3">
        <div className="overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--bg)]">
          {terminal ? (
            <div className="flex items-start justify-between gap-2 py-2.5 pr-2 pl-3.5">
              <pre className="min-w-0 flex-1 py-0.5 font-[family-name:var(--font-site-mono)] text-[12.5px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
                <span className="text-[var(--faint)] select-none">$ </span>
                <code ref={codeRef}>{option.code}</code>
              </pre>
              {copyButton}
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--card)]/50 py-1 pr-1.5 pl-3.5">
                <span className="min-w-0 truncate font-[family-name:var(--font-site-mono)] text-[11px] text-[var(--muted)]">
                  {option.where}
                </span>
                {copyButton}
              </div>
              <pre className="px-3.5 py-3 font-[family-name:var(--font-site-mono)] text-[12.5px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
                <code ref={codeRef}>{option.code}</code>
              </pre>
            </>
          )}
        </div>

        <p className="mt-2.5 text-[12px] leading-relaxed text-[var(--muted)]">{option.hint}</p>

        <span className="sr-only" aria-live="polite">
          {copy === 'copied' && t('copiedSr')}
        </span>
        {copy === 'manual' && (
          <p className="mt-2 text-[12px] text-[var(--fg)]" aria-live="polite">
            {t('manual')}
          </p>
        )}

        {note && (
          <p className="mt-3 flex items-start gap-2 rounded-lg bg-[var(--pill)] px-2.5 py-2 text-[12px] leading-snug text-[var(--muted)]">
            <Info aria-hidden strokeWidth={1.75} className="mt-0.5 size-3.5 shrink-0 text-[var(--faint)]" />
            <span>{note}</span>
          </p>
        )}
      </div>
      {market && (
        <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 border-t border-[var(--line)] px-4 py-2.5 text-[12px] text-[var(--muted)]">
          <span>{t('inOpenCode')}</span>
          <code className="min-w-0 font-[family-name:var(--font-site-mono)] text-[12px] text-[var(--fg)] [overflow-wrap:anywhere]">{market}</code>
          <Link href="/market" className="ml-auto font-medium text-[var(--fg)] hover:underline hover:underline-offset-4">
            {t('marketLink')}
          </Link>
        </p>
      )}
    </section>
  );
}
