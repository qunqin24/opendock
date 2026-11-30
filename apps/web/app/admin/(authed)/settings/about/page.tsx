import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SettingsAbout } from '@/components/admin/features/settings/about';
import { requireAdminPage } from '@/lib/admin/guard';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('about') };
}

export default async function AboutPage() {
  await requireAdminPage();
  return <SettingsAbout />;
}
