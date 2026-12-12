import { requireUser } from "@/lib/auth/session";
import { listBusinesses } from "@/services/business.service";
import { BusinessForm } from "@/components/dashboard/business-form";

export default async function SettingsPage() {
  const user = await requireUser();
  const [business] = await listBusinesses(user.id);
  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{business ? "Business profile" : "Set up your business"}</h1>
        <p className="mt-1 text-sm text-muted">This is the context PostPilot uses for every post it writes.</p>
      </div>
      <BusinessForm business={business} />
    </div>
  );
}
