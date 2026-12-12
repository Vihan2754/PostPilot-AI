import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { Shell } from "@/components/dashboard/shell";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  return <Shell user={{ name: session.user.name ?? "", email: session.user.email ?? "" }}>{children}</Shell>;
}
