import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { listBusinesses } from "@/services/business.service";
import { Studio } from "@/components/content-studio/studio";

export default async function ContentStudioPage() {
  const user = await requireUser();
  const [business] = await listBusinesses(user.id);
  if (!business) {
    return (
      <div className="max-w-md space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Content Studio</h1>
        <p className="text-sm text-muted">Add your business details first so posts are written from your real facts.</p>
        <Link href="/settings" className="text-sm font-medium text-brand underline">Create business profile</Link>
      </div>
    );
  }
  return <Studio businessId={business.id} businessName={business.name} defaultAudience={business.targetAudience} />;
}
