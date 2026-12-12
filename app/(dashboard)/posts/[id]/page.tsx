import { PostDetail } from "@/components/posts/post-detail";
export default async function PostPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ schedule?: string }> }) {
  const { schedule } = await searchParams;
  return <PostDetail id={(await params).id} scheduleDate={schedule && /^\d{4}-\d{2}-\d{2}$/.test(schedule) ? schedule : undefined} />;
}
