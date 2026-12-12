import { AuthForm } from "@/components/auth-form";
import Image from "next/image";
import { Send } from "lucide-react";
import Link from "next/link";

export default function Page() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-950 p-4 sm:p-8 lg:h-dvh lg:overflow-hidden">
      <div className="grid w-full max-w-6xl overflow-hidden rounded-[2rem] bg-gradient-to-br from-white via-amber-50 to-amber-100 shadow-2xl shadow-black/30 lg:h-[calc(100dvh-4rem)] lg:min-h-0 lg:grid-cols-[0.88fr_1.12fr]">
        <section className="flex min-h-[600px] flex-col p-7 text-slate-900 sm:p-10 lg:min-h-0 lg:p-8">
          <Link href="/" className="inline-flex w-fit items-center gap-2 rounded-full border border-slate-300/80 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-teal-700 hover:text-teal-800">
            <Send className="size-4 text-teal-700" aria-hidden />
            PostPilot AI
          </Link>

          <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12 lg:min-h-0 lg:py-4">
            <div className="mb-8 text-center lg:mb-4">
              <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-teal-800">Welcome back</p>
              <h1 className="text-3xl font-semibold tracking-tight">Sign in to PostPilot</h1>
              <p className="mt-2 text-sm text-slate-600">Pick up where your next great post begins.</p>
            </div>
            <AuthForm
              mode="login"
              className="space-y-5 lg:space-y-4 [&_input]:h-12 [&_input]:rounded-full [&_input]:border-slate-200 [&_input]:bg-white/80 [&_input]:text-slate-900 [&_button]:h-12 [&_button]:rounded-full [&_button]:bg-amber-300 [&_button]:text-slate-950 [&_button]:hover:bg-amber-400 [&_p]:text-slate-600 [&_p_a]:text-teal-800"
            />
          </div>

          <p className="flex justify-between gap-4 text-xs text-slate-500">
            <span>Plan, create, and publish with confidence.</span>
            <span>© PostPilot AI</span>
          </p>
        </section>

        <aside className="relative m-3 mt-0 min-h-[320px] overflow-hidden rounded-[1.5rem] bg-slate-950 sm:min-h-[420px] lg:m-4 lg:ml-0">
          <Image
            src="/images/social-media-login.png"
            alt="Social media icons rising above a pair of hands"
            fill
            priority
            sizes="(min-width: 1024px) 55vw, 100vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/10 to-slate-950/10" />
          <div className="absolute left-5 top-5 rounded-full border border-white/25 bg-slate-950/40 px-4 py-2 text-xs font-medium text-white backdrop-blur sm:left-8 sm:top-8">
            Your socials, in sync
          </div>
          <div className="absolute bottom-7 left-6 right-6 text-white sm:bottom-10 sm:left-10 sm:right-10">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-teal-200">One place for your presence</p>
            <h2 className="mt-3 max-w-md text-2xl font-semibold leading-tight sm:text-3xl">Make every post work harder for your brand.</h2>
            <p className="mt-3 max-w-md text-sm leading-6 text-white/75">Create, organize, and keep your social channels moving forward.</p>
          </div>
        </aside>
      </div>
    </main>
  );
}
