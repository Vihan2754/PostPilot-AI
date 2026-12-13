"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "@/lib/utils/client-api";
import type { getDashboardActivity, getDashboardStats } from "@/services/analytics.service";
import { Card } from "@/components/ui/primitives";
import { ApprovalBadge, PublishBadge, platformLabel } from "@/components/posts/badges";

export type Stats = Awaited<ReturnType<typeof getDashboardStats>>;
export type Activity = Awaited<ReturnType<typeof getDashboardActivity>>;

const C = { brand: "hsl(var(--brand))", warn: "hsl(var(--warn))", danger: "hsl(var(--danger))", good: "hsl(var(--good))", muted: "hsl(var(--muted))", line: "hsl(var(--line))" };
const tip = { contentStyle: { background: "hsl(var(--surface))", border: "1px solid hsl(var(--line))", borderRadius: 6, fontSize: 12, color: "hsl(var(--ink))" }, cursor: { fill: "hsl(var(--line) / 0.4)" } };
const axis = { stroke: C.muted, fontSize: 12, tickLine: false, axisLine: false } as const;
const when = (d: string | Date | null) => (d ? format(new Date(d), "d MMM, HH:mm") : "–");

function Stat({ label, value, href, tone }: { label: string; value: number; href?: string; tone?: string }) {
  const body = (<Card className="p-4 text-center transition-colors hover:border-brand/50"><p className="min-h-8 text-xs text-muted">{label}</p><p className={`mt-1 text-2xl font-semibold ${tone ?? ""}`}>{value}</p></Card>);
  return href ? <Link href={href}>{body}</Link> : body;
}
function Panel({ title, children, empty }: { title: string; children: React.ReactNode; empty?: string }) {
  return <Card className="p-4"><h2 className="mb-3 text-sm font-semibold">{title}</h2>{empty ? <p className="py-8 text-center text-sm text-muted">{empty}</p> : children}</Card>;
}

export function DashboardView({ initialStats, initialActivity }: { initialStats: Stats; initialActivity: Activity }) {
  const opts = { refetchInterval: 10_000 };
  const { data: s = initialStats } = useQuery({ queryKey: ["dash-stats"], queryFn: () => api<Stats>("/api/dashboard/stats"), initialData: initialStats, ...opts });
  const { data: a = initialActivity } = useQuery({ queryKey: ["dash-activity"], queryFn: () => api<Activity>("/api/dashboard/activity"), initialData: initialActivity, ...opts });
  const c = s.counts;
  const hasPosts = c.total > 0;
  const hasJobs = s.publishSummary.published + s.publishSummary.failed + s.publishSummary.inFlight > 0;

  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1><p className="mt-1 text-sm text-muted">Live numbers from your posts and publishing jobs. Publishing is simulated.</p></div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <Stat label="Total posts" value={c.total} href="/posts" />
        <Stat label="Drafts" value={c.draft} href="/posts" />
        <Stat label="Pending approval" value={c.pendingApproval} href="/posts" tone={c.pendingApproval ? "text-warn" : ""} />
        <Stat label="Approved" value={c.approved} href="/posts" />
        <Stat label="Scheduled" value={c.scheduled} href="/calendar" />
        <Stat label="Published" value={c.published} href="/publishing" tone="text-good" />
        <Stat label="Failed jobs" value={c.failedJobs} href="/publishing" tone={c.failedJobs ? "text-danger" : ""} />
      </div>

      {!hasPosts && <Card className="p-6 text-sm"><p className="font-medium">No posts yet</p><p className="mt-1 text-muted">Generate your first post in the <Link className="text-brand underline" href="/content-studio">Content Studio</Link>. Charts fill in as you work.</p></Card>}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Panel title="Activity, last 8 weeks" empty={!hasPosts ? "No activity yet" : undefined}>
            <div className="h-64" role="img" aria-label="Weekly posts created, published and failed">
              <ResponsiveContainer><BarChart data={s.weekly}><CartesianGrid stroke={C.line} vertical={false} /><XAxis dataKey="week" {...axis} /><YAxis allowDecimals={false} width={28} {...axis} /><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="created" name="Created" fill={C.brand} radius={[3, 3, 0, 0]} /><Bar dataKey="published" name="Published" fill={C.good} radius={[3, 3, 0, 0]} /><Bar dataKey="failed" name="Failed" fill={C.danger} radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer>
            </div>
          </Panel>
        </div>
        <Panel title="Publishing results" empty={!hasJobs ? "Nothing published yet" : undefined}>
          <p className="text-3xl font-semibold">{s.publishSummary.successRate ?? 0}%<span className="ml-2 text-sm font-normal text-muted">success rate</span></p>
          <dl className="mt-3 space-y-1.5 text-sm">
            {[["Published", s.publishSummary.published, "text-good"], ["Failed", s.publishSummary.failed, "text-danger"], ["In progress", s.publishSummary.inFlight, ""], ["Cancelled", s.publishSummary.cancelled, "text-muted"]].map(([k, v, t]) => <div key={k as string} className="flex justify-between"><dt className="text-muted">{k}</dt><dd className={`font-medium ${t}`}>{v}</dd></div>)}
          </dl>
        </Panel>
        <Panel title="Posts by status" empty={!hasPosts ? "No posts yet" : undefined}>
          <div className="h-52" role="img" aria-label="Posts by approval status">
            <ResponsiveContainer><BarChart data={s.statusDistribution} layout="vertical" margin={{ left: 8 }}><XAxis type="number" allowDecimals={false} {...axis} /><YAxis type="category" dataKey="name" width={64} tick={{ ...axis, textAnchor: "start" }} tickMargin={64} /><Tooltip {...tip} /><Bar dataKey="value" name="Posts" fill={C.brand} radius={[0, 3, 3, 0]} /></BarChart></ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Posts by platform" empty={!hasPosts ? "No posts yet" : undefined}>
          <div className="h-52" role="img" aria-label="Posts by platform">
            <ResponsiveContainer><PieChart><Pie data={s.platformDistribution} dataKey="value" nameKey="name" innerRadius={45} outerRadius={75} paddingAngle={2} stroke="none">{s.platformDistribution.map((_, i) => <Cell key={i} fill={[C.brand, C.warn][i]} />)}</Pie><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 12 }} /></PieChart></ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Upcoming scheduled" empty={a.upcoming.length === 0 ? "Nothing scheduled" : undefined}>
          <ul className="space-y-2 text-sm">{a.upcoming.map((j) => <li key={j.id}><Link className="font-medium hover:text-brand" href={`/posts/${j.post.id}`}>{j.post.title}</Link><span className="block text-xs text-muted">{platformLabel(j.platform)} · {when(j.scheduledFor)}</span></li>)}</ul>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Recent posts" empty={a.recentPosts.length === 0 ? "No posts yet" : undefined}>
          <ul className="space-y-2.5 text-sm">{a.recentPosts.map((p) => <li key={p.id} className="flex items-center justify-between gap-2"><Link className="truncate font-medium hover:text-brand" href={`/posts/${p.id}`}>{p.title}</Link><ApprovalBadge status={p.approvalStatus} /></li>)}</ul>
        </Panel>
        <Panel title="Recent publishing activity" empty={a.recentJobs.length === 0 ? "No publishing activity yet" : undefined}>
          <ul className="space-y-2.5 text-sm">{a.recentJobs.map((j) => <li key={j.id} className="flex items-center justify-between gap-2"><span className="min-w-0"><Link className="block truncate font-medium hover:text-brand" href={`/posts/${j.post.id}`}>{j.post.title}</Link><span className="text-xs text-muted">{platformLabel(j.platform)} · {when(j.completedAt)}</span></span><PublishBadge status={j.status} /></li>)}</ul>
        </Panel>
      </div>
    </div>
  );
}
