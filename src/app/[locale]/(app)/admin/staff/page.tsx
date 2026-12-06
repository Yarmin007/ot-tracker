import { requireAdmin, loadStaff } from '@/lib/adminData';
import { StaffList } from '@/components/admin/StaffList';

/** Everyone who has signed up, and their roles. Admins only. */
export default async function StaffPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const { admin, myId } = await requireAdmin(locale);
  const { staff } = await loadStaff(admin, { withCounts: true, viewerId: myId });
  return (
    <main className="max-w-[1600px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <StaffList locale={locale} staff={staff} myId={myId} />
    </main>
  );
}
