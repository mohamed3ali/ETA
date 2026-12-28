import { Sidebar } from '@/components/dashboard/sidebar';
import { Topbar } from '@/components/dashboard/topbar';
import { AuthGate } from '@/components/dashboard/auth-gate';
import { TrialBanner } from '@/components/dashboard/trial-banner';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGate>
      <div className="flex h-screen overflow-hidden">
        <Sidebar />
        <div className="flex flex-1 flex-col overflow-hidden">
          <Topbar />
          <main className="relative flex-1 overflow-y-auto bg-muted/20 p-5 md:p-8">
            <div className="mx-auto max-w-7xl">
              <TrialBanner />
              {children}
            </div>
          </main>
        </div>
      </div>
    </AuthGate>
  );
}
