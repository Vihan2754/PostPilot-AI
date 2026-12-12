import { AuthForm } from "@/components/auth-form";
export default function Page() {
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <div className="w-full max-w-sm space-y-6">
        <h1 className="text-2xl font-semibold tracking-tight">Create your account</h1>
        <AuthForm mode="register" />
      </div>
    </main>
  );
}
