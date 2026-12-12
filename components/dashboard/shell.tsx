"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { useTheme } from "next-themes";
import { LayoutDashboard, Sparkles, FileText, CalendarDays, Activity, Settings, LogOut, Moon, Sun, Send } from "lucide-react";
import { cn } from "@/lib/utils/cn";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/content-studio", label: "Content Studio", icon: Sparkles },
  { href: "/posts", label: "Posts", icon: FileText },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/publishing", label: "Publishing", icon: Activity },
  { href: "/settings", label: "Business profile", icon: Settings },
];

export function Shell({ user, children }: { user: { name: string; email: string }; children: React.ReactNode }) {
  const path = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <div className="min-h-screen md:grid md:grid-cols-[232px_1fr]">
      <aside className="flex flex-col border-b border-line bg-surface md:sticky md:top-0 md:h-screen md:border-b-0 md:border-r">
        <div className="flex items-center gap-2 px-4 py-4 font-semibold"><Send className="size-5 text-brand" aria-hidden /> PostPilot AI</div>
        <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-1 md:flex-col md:overflow-visible">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} aria-current={path.startsWith(href) ? "page" : undefined}
              className={cn("flex items-center gap-2 whitespace-nowrap rounded px-3 py-2 text-sm transition-colors hover:bg-line/50", path.startsWith(href) && "bg-brand/10 font-medium text-brand")}>
              <Icon className="size-4" aria-hidden /> {label}
            </Link>
          ))}
        </nav>
        <div className="hidden items-center justify-between gap-2 border-t border-line p-3 md:flex">
          <div className="min-w-0"><p className="truncate text-sm font-medium">{user.name}</p><p className="truncate text-xs text-muted">{user.email}</p></div>
          <div className="flex">
            <button aria-label="Toggle theme" className="rounded p-2 hover:bg-line/50" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
              <Sun className="size-4 dark:hidden" /><Moon className="hidden size-4 dark:block" />
            </button>
            <button aria-label="Sign out" className="rounded p-2 hover:bg-line/50" onClick={() => signOut({ callbackUrl: "/login" })}><LogOut className="size-4" /></button>
          </div>
        </div>
      </aside>
      <main className="mx-auto w-full max-w-5xl p-5 md:p-8">{children}</main>
    </div>
  );
}
