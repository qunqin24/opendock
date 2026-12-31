import { ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { HealthMark } from '@/components/icons';
import { InstallBox } from '@/components/install-box';
import { Link } from '@/i18n/navigation';
import { MCP_SNIPPETS } from '@/lib/mcp';
import type { Locale } from '@/i18n/routing';
import { pageMetadata } from '@/lib/seo';

type Props = { params: Promise<{ locale: Locale }> };

const REPO = 'https://github.com/qunqin24/opendock';

const SIGNALS = [
  { id: 'downloads', weight: '35%' },
  { id: 'stars', weight: '35%' },
  { id: 'activity', weight: '20%' },
  { id: 'momentum', weight: '10%' },
] as const;

const LEVELS = ['ok', 'warn', 'danger'] as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'about' });
  return pageMetadata({ locale, path: '/about', title: t('metaTitle'), description: t('metaDescription') });
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="blk">
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
    </section>
  );
}

const Keyword = () => <code className="text-[var(--fg)]">opencode-plugin</code>;
const Chevron = () => <ChevronRight aria-hidden strokeWidth={1.75} />;

export default async function AboutPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('about');
  const sig = await getTranslations('plugin.signal');
  const home = await getTranslations('home');

  return (
    <div className="page">
      <h1>{t('title')}</h1>
      <p className="lead">{t('lead')}</p>

      <Section id="ranking" title={t('ranking')}>
        <p className="mute">{t('rankingIntro')}</p>
        <ul className="quad">
          {SIGNALS.map(({ id, weight }) => (
            <li key={id}>
              <b>{weight}</b>
              <h3>{sig(id)}</h3>
              <p>{t(`signals.${id}`)}</p>
            </li>
          ))}
        </ul>
        <p className="mute mt-4 text-[15px]">{t('archived')}</p>
      </Section>

      <Section id="health" title={t('health')}>
        <ul className="kv [--k:220px] [--km:120px]">
          {LEVELS.map((level) => (
            <li key={level}>
              <span><HealthMark level={level} withLabel /></span>
              <span>{t(`healthBody.${level}`)}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="listing" title={t('authors')}>
        <ul className="quad one">
          <li>
            <h3>{t('listTitle')}</h3>
            <p>{t.rich('listBody', { keyword: () => <Keyword /> })}</p>
            <Link href="/submit" className="link">{t('submitCta')} <Chevron /></Link>
          </li>
          <li>
            <h3>{t('fixTitle')}</h3>
            <p>{t('fixBody')}</p>
            <Link href="/submit?type=category" className="link">{t('categoryCta')} <Chevron /></Link>
            <Link href="/submit?type=report" className="link">{t('fixCta')} <Chevron /></Link>
          </li>
          <li>
            <h3>{t('removeTitle')}</h3>
            <p>{t.rich('removeBody', { keyword: () => <Keyword /> })}</p>
            <a href={`${REPO}/issues/new?template=removal-request.yml`} className="link">{t('removeCta')} <Chevron /></a>
          </li>
        </ul>
      </Section>

      <Section id="mcp" title={t('mcpTitle')}>
        <p className="mute">{t('mcpIntro')}</p>
        <InstallBox
          options={[
            { id: 'claude', label: 'Claude Code', where: 'terminal', hint: home('mcpHint.claude'), code: MCP_SNIPPETS.claude },
            { id: 'opencode', label: 'OpenCode', where: 'opencode.json', hint: home('mcpHint.opencode'), code: MCP_SNIPPETS.opencode },
            { id: 'endpoint', label: home('mcpEndpoint'), where: 'URL', hint: home('mcpHint.endpoint'), code: MCP_SNIPPETS.endpoint },
          ]}
        />
        <h3 className="mt-8 mb-3">{t('mcpTools')}</h3>
        <ul className="kv [--k:200px] [--km:128px]">
          {(['search_plugins', 'get_plugin', 'list_categories'] as const).map((tool) => (
            <li key={tool}>
              <code>{tool}</code>
              <span>{t(`mcpTool.${tool}`)}</span>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
