import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { PayScreen } from '@/components/admin/pay-screen';
import { pageStaffWith } from '@/lib/admin/queries';

export const metadata: Metadata = { title: 'Pay' };

/* Reads the signed-in staff row, so never prerendered (see access/page.tsx). */
export const dynamic = 'force-dynamic';

/**
 * The counter's payment screen: the UPI code on its own, for a guest paying
 * for something that is not a running session — a snack, a buyout deposit, a
 * bill settled after the bay was already stopped.
 */
export default async function PayPage() {
  const page = await pageStaffWith('pay', async () => null);
  if (!page) redirect('/admin/login');

  return <PayScreen />;
}
