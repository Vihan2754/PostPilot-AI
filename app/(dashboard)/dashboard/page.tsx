import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { listBusinesses } from "@/services/business.service";
import { getDashboardActivity, getDashboardStats } from "@/services/analytics.service";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { Card } from "@/components/ui/primitives";

export default async function DashboardPage() {
  const user = await requireUser();
  const businesses = await listBusinesses(user.id);
  if (businesses.length === 0) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <Card className="p-6"><p className="font-medium">Add your business first</p><p className="mt-1 text-sm text-muted">PostPilot writes from your verified business facts, so it needs a profile before it can generate anything.</p>
          <Link href="/settings" className="mt-4 inline-block text-sm font-medium text-brand underline">Create business profile</Link></Card>
      </div>
    );
  }
  const [stats, activity] = await Promise.all([getDashboardStats(user.id), getDashboardActivity(user.id)]);
  // Dates cross the server/client boundary as ISO strings; the view formats them with new Date().
  return <DashboardView initialStats={JSON.parse(JSON.stringify(stats))} initialActivity={JSON.parse(JSON.stringify(activity))} />;
}
