import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SettingsAnalytics } from '@/components/admin/features/settings/analytics';
import { requireAdminPage } from '@/lib/admin/guard';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('analytics') };
}

export default async function AnalyticsPage() {
  await requireAdminPage();
  return <SettingsAnalytics />;
}
