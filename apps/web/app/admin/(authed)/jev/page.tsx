import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { JevPanel } from '@/components/admin/features/jev';
import { requireAdminPage } from '@/lib/admin/guard';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('jev') };
}

export default async function JevPage() {
  await requireAdminPage();
  return <JevPanel />;
}
