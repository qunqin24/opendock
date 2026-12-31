import { useTranslations } from 'next-intl';
import { CategoryIcon } from '@/components/category-icon';
import type { HealthLevel } from '@/lib/data';

/** One icon language for the site: Lucide, thin strokes. */
export const STROKE = 1.75;

export function CatIcon({ name, className = 'size-3.5' }: { name: string; className?: string }) {
  return <CategoryIcon name={name} className={className} strokeWidth={STROKE} />;
}

/** A plugin's health as a small mark; colour and shape both change with the level. */
export function HealthMark({ level, withLabel = false }: { level: HealthLevel; withLabel?: boolean }) {
  const t = useTranslations('health');
  const mark = <span aria-hidden className={`dot ${level}`} title={t(level)} />;
  if (withLabel) return <span className="hp">{mark}{t(level)}</span>;
  return <>{mark}<span className="sr-only">{t(level)}</span></>;
}
