import { requireAdmin, loadStaff } from '@/lib/adminData';
import { LeadingTeachers } from '@/components/admin/LeadingTeachers';

/** Leading teachers (LTs) and the staff under each. Admins only. */
export default async function LtsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const { admin, myId } = await requireAdmin(locale);
  const { staff, ltReady } = await loadStaff(admin, { viewerId: myId });
  return (
    <main className="max-w-[1600px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <LeadingTeachers locale={locale} staff={staff} ltReady={ltReady} />
    </main>
  );
}
