import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { listBusinesses } from "@/services/business.service";
import { PostEditor } from "@/components/posts/post-editor";

export default async function NewPostPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { date } = await searchParams;
  const user = await requireUser();
  const [business] = await listBusinesses(user.id);
  if (!business) return <p className="text-sm">Create a <Link className="text-brand underline" href="/settings">business profile</Link> first.</p>;
  return (
    <div className="max-w-2xl space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">New post</h1>
      <PostEditor businessId={business.id} scheduleDate={date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined} />
    </div>
  );
}
