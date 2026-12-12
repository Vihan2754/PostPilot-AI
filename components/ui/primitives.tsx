import * as React from "react";
import { cn } from "@/lib/utils/cn";

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "outline" | "ghost" | "danger" };
export const Button = React.forwardRef<HTMLButtonElement, BtnProps>(({ className, variant = "primary", ...p }, ref) => (
  <button ref={ref} className={cn("inline-flex h-9 items-center justify-center gap-2 rounded px-3.5 text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50",
    variant === "primary" && "bg-brand text-brand-ink hover:opacity-90",
    variant === "outline" && "border border-line bg-surface hover:bg-bg",
    variant === "ghost" && "hover:bg-line/50",
    variant === "danger" && "bg-danger text-white hover:opacity-90", className)} {...p} />
));
Button.displayName = "Button";

const field = "w-full rounded border border-line bg-surface px-3 text-sm placeholder:text-muted/70 disabled:opacity-60";
export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => <input ref={ref} className={cn(field, "h-9", className)} {...p} />);
Input.displayName = "Input";
export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => <textarea ref={ref} className={cn(field, "min-h-20 py-2", className)} {...p} />);
Textarea.displayName = "Textarea";
export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...p }, ref) => <select ref={ref} className={cn(field, "h-9", className)} {...p} />);
Select.displayName = "Select";

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && !error && <span className="block text-xs text-muted">{hint}</span>}
      {error && <span role="alert" className="block text-xs text-danger">{error}</span>}
    </label>
  );
}
export const Card = ({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) => <div className={cn("rounded-lg border border-line bg-surface", className)} {...p} />;
export const Skeleton = ({ className }: { className?: string }) => <div className={cn("animate-pulse rounded bg-line/60", className)} />;
export const Badge = ({ tone = "neutral", children }: { tone?: "neutral" | "good" | "warn" | "danger" | "brand"; children: React.ReactNode }) => (
  <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
    tone === "neutral" && "bg-line/60 text-muted", tone === "good" && "bg-good/15 text-good", tone === "warn" && "bg-warn/15 text-warn", tone === "danger" && "bg-danger/15 text-danger", tone === "brand" && "bg-brand/15 text-brand")}>{children}</span>
);
