"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { addDays, addMonths, addWeeks, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameDay, isSameMonth, startOfMonth, startOfWeek } from "date-fns";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { api } from "@/lib/utils/client-api";
import { cn } from "@/lib/utils/cn";
import { Button, Card, Select, Skeleton } from "@/components/ui/primitives";

type Item = { id: string; postId: string; title: string; platform: string; status: string; at: string };
const WEEK = { weekStartsOn: 1 } as const;
const TONE: Record<string, string> = {
  PUBLISHED: "bg-good/15 text-good", SCHEDULED: "bg-brand/15 text-brand", QUEUED: "bg-brand/15 text-brand",
  PROCESSING: "bg-warn/15 text-warn", FAILED: "bg-danger/15 text-danger",
};
const dayKey = (d: Date) => format(d, "yyyy-MM-dd");

export function CalendarView() {
  const [view, setView] = useState<"month" | "week">("month");
  const [cursor, setCursor] = useState(() => new Date());
  const [platform, setPlatform] = useState("");

  // Range is computed in the viewer's local time and sent as ISO (UTC) instants; the DB stores UTC.
  const days = useMemo(() => view === "month"
    ? eachDayOfInterval({ start: startOfWeek(startOfMonth(cursor), WEEK), end: endOfWeek(endOfMonth(cursor), WEEK) })
    : eachDayOfInterval({ start: startOfWeek(cursor, WEEK), end: endOfWeek(cursor, WEEK) }), [view, cursor]);
  const from = days[0].toISOString(); const to = addDays(days[days.length - 1], 1).toISOString();
  const qs = new URLSearchParams({ from, to, ...(platform && { platform }) }).toString();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["calendar", qs], queryFn: () => api<Item[]>(`/api/calendar?${qs}`), refetchInterval: 15_000 });

  const byDay = useMemo(() => {
    const m = new Map<string, Item[]>();
    for (const i of [...(data ?? [])].sort((a, b) => +new Date(a.at) - +new Date(b.at))) { const k = dayKey(new Date(i.at)); m.set(k, [...(m.get(k) ?? []), i]); }
    return m;
  }, [data]);

  const step = (n: number) => setCursor(view === "month" ? addMonths(cursor, n) : addWeeks(cursor, n));
  const title = view === "month" ? format(cursor, "MMMM yyyy") : `${format(days[0], "d MMM")} – ${format(days[6], "d MMM yyyy")}`;
  const maxChips = view === "month" ? 3 : 20;
  const today = new Date();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Calendar</h1>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Select aria-label="Platform" className="w-36" value={platform} onChange={(e) => setPlatform(e.target.value)}><option value="">All platforms</option><option value="FACEBOOK">Facebook</option><option value="INSTAGRAM">Instagram</option></Select>
          <div className="flex overflow-hidden rounded border border-line" role="group" aria-label="View">
            {(["month", "week"] as const).map((v) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)} className={cn("h-9 px-3 text-sm capitalize", view === v ? "bg-brand text-brand-ink" : "bg-surface hover:bg-bg")}>{v}</button>)}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outline" aria-label="Previous" onClick={() => step(-1)}><ChevronLeft className="size-4" /></Button>
        <Button variant="outline" onClick={() => setCursor(new Date())}>Today</Button>
        <Button variant="outline" aria-label="Next" onClick={() => step(1)}><ChevronRight className="size-4" /></Button>
        <h2 className="ml-2 text-lg font-medium" aria-live="polite">{title}</h2>
      </div>

      {isError && <Card className="p-4 text-sm">Couldn't load the calendar. <button className="text-brand underline" onClick={() => refetch()}>Try again</button></Card>}
      <Card className="overflow-x-auto">
        <div className="min-w-[640px]">
          <div className="grid grid-cols-7 border-b border-line text-xs text-muted">{days.slice(0, 7).map((d) => <div key={d.getTime()} className="px-2 py-2">{format(d, "EEE")}</div>)}</div>
          <div className="grid grid-cols-7">
            {days.map((d) => {
              const items = byDay.get(dayKey(d)) ?? [];
              const past = d < new Date(today.getFullYear(), today.getMonth(), today.getDate());
              return (
                <div key={d.getTime()} className={cn("group relative border-b border-r border-line p-1.5", view === "month" ? "min-h-28" : "min-h-72", view === "month" && !isSameMonth(d, cursor) && "bg-bg/60 text-muted")}>
                  <div className="flex items-center justify-between">
                    <span className={cn("grid size-6 place-items-center rounded-full text-xs", isSameDay(d, today) && "bg-brand text-brand-ink")}>{format(d, "d")}</span>
                    {!past && <Link href={`/posts/new?date=${dayKey(d)}`} aria-label={`Create a post for ${format(d, "d MMMM")}`} className="rounded p-1 opacity-0 hover:bg-line/60 focus-visible:opacity-100 group-hover:opacity-100"><Plus className="size-3.5" /></Link>}
                  </div>
                  <ul className="mt-1 space-y-1">
                    {isLoading && <li><Skeleton className="h-4" /></li>}
                    {items.slice(0, maxChips).map((i) => (
                      <li key={i.id}><Link href={`/posts/${i.postId}`} title={`${i.title} · ${i.platform.toLowerCase()} · ${i.status.toLowerCase()}`} className={cn("block truncate rounded px-1.5 py-0.5 text-xs", TONE[i.status] ?? "bg-line/60")}>{format(new Date(i.at), "HH:mm")} {i.platform === "FACEBOOK" ? "FB" : "IG"} · {i.title}</Link></li>
                    ))}
                    {items.length > maxChips && <li className="px-1 text-xs text-muted">+{items.length - maxChips} more (use week view)</li>}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      </Card>
      <div className="flex flex-wrap gap-3 text-xs text-muted">{[["Scheduled", "bg-brand/15 text-brand"], ["Published (simulated)", "bg-good/15 text-good"], ["Processing", "bg-warn/15 text-warn"], ["Failed", "bg-danger/15 text-danger"]].map(([l, c]) => <span key={l} className={cn("rounded px-1.5 py-0.5", c)}>{l}</span>)}<span>Times are shown in your local time. Hover a day and press + to start a post for it.</span></div>
    </div>
  );
}
