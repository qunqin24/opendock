import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Review } from '@/components/admin/features/review';
import { requireAdminPage } from '@/lib/admin/guard';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('review') };
}

export default async function ReviewPage() {
  await requireAdminPage();
  return <Review />;
}
