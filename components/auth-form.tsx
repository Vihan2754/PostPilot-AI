"use client";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { registerSchema, loginSchema } from "@/lib/validation/schemas";
import { api, ClientApiError } from "@/lib/utils/client-api";
import { Button, Field, Input } from "@/components/ui/primitives";
import { cn } from "@/lib/utils/cn";

type Values = { name?: string; email: string; password: string };

export function AuthForm({ mode, className }: { mode: "login" | "register"; className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const { register, handleSubmit, formState: { errors } } = useForm<Values>({ resolver: zodResolver(mode === "register" ? registerSchema : loginSchema) as never });

  async function onSubmit(v: Values) {
    setBusy(true);
    try {
      if (mode === "register") await api("/api/auth/register", v);
      const res = await signIn("credentials", { email: v.email, password: v.password, redirect: false });
      if (res?.error) throw new ClientApiError("BAD_LOGIN", "Email or password is incorrect");
      router.push(mode === "register" ? "/settings?welcome=1" : "/dashboard");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className={cn("space-y-4", className)} noValidate>
      {mode === "register" && <Field label="Name" error={errors.name?.message}><Input autoComplete="name" {...register("name")} /></Field>}
      <Field label="Email" error={errors.email?.message}><Input type="email" autoComplete="email" {...register("email")} /></Field>
      <Field label="Password" error={errors.password?.message} hint={mode === "register" ? "At least 8 characters" : undefined}>
        <Input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} {...register("password")} />
      </Field>
      <Button type="submit" className="w-full" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}</Button>
      <p className="text-center text-sm text-muted">
        {mode === "login" ? <>New here? <Link className="text-brand underline" href="/register">Create an account</Link></> : <>Already registered? <Link className="text-brand underline" href="/login">Sign in</Link></>}
      </p>
    </form>
  );
}
