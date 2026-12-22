import { redirect } from "next/navigation";
import { getUser, userCount } from "@/lib/auth";
import { loginAction } from "@/lib/actions";
import { ActionForm, SubmitButton } from "@/components/forms";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if ((await userCount()) === 0) redirect("/setup");
  if (await getUser()) redirect("/");
  return (
    <main className="min-h-dvh bg-white">
     <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-10">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.png" alt="Reliable Management & Rentals" width={448} height={208} className="mx-auto mb-6 h-auto w-64" />
      <h1 className="text-center text-2xl font-bold tracking-tight text-slate-900">Task Tracker</h1>
      <p className="mt-2 mb-8 text-center text-slate-600">Sign in to see your tasks.</p>
      <ActionForm action={loginAction} resetOnOk={false} className="space-y-5">
        <div>
          <label className="label" htmlFor="username">Username</label>
          <input
            id="username" name="username" className="input" autoComplete="username"
            autoCapitalize="none" autoCorrect="off" spellCheck={false} required
          />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" name="password" type="password" className="input" autoComplete="current-password" required />
        </div>
        <SubmitButton className="btn btn-primary w-full" pendingText="Signing in…">Sign in</SubmitButton>
      </ActionForm>
      <p className="mt-8 text-center text-sm text-slate-500">Forgot your password? Ask your account manager to reset it.</p>
     </div>
    </main>
  );
}
