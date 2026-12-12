import { auth } from "./index";
import { unauthorized } from "@/lib/utils/api";
/** Backend authorization entry point: every route calls this, never trusting the frontend. */
export async function requireUser() {
  const session = await auth();
  if (!session?.user?.id) throw unauthorized();
  return { id: session.user.id, email: session.user.email ?? "", name: session.user.name ?? "" };
}
