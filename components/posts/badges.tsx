import { Badge } from "@/components/ui/primitives";
type Tone = "neutral" | "good" | "warn" | "danger" | "brand";
const APPROVAL: Record<string, [string, Tone]> = { DRAFT: ["Draft", "neutral"], PENDING_APPROVAL: ["Pending approval", "warn"], APPROVED: ["Approved", "good"], REJECTED: ["Rejected", "danger"] };
const PUBLISH: Record<string, [string, Tone]> = { QUEUED: ["Queued", "brand"], SCHEDULED: ["Scheduled", "brand"], PROCESSING: ["Processing", "warn"], PUBLISHED: ["Published (simulated)", "good"], FAILED: ["Failed", "danger"], CANCELLED: ["Cancelled", "neutral"] };
export const ApprovalBadge = ({ status }: { status: string }) => <Badge tone={APPROVAL[status]?.[1]}>{APPROVAL[status]?.[0] ?? status}</Badge>;
export const PublishBadge = ({ status }: { status: string }) => <Badge tone={PUBLISH[status]?.[1]}>{PUBLISH[status]?.[0] ?? status}</Badge>;
export const platformLabel = (p: string) => (p === "FACEBOOK" ? "Facebook" : "Instagram");
