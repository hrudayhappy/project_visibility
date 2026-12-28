import { Side } from '@/components/side';
import { ToastHost } from '@/components/ui';
import { requireUser } from '@/server/auth';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return <ToastHost><div className="shell"><Side role={user.role} /><main className="main">{children}</main></div></ToastHost>;
}
