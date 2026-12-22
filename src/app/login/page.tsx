import { redirect } from "next/navigation";
import { getUser, userCount } from "@/lib/auth";
import { loginAction } from "@/lib/actions";
import { ActionForm, SubmitButton } from "@/components/forms";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if ((await userCount()) === 0) redirect("/setup");
  if (await getUser()) redirect("/");
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-10">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon-192.png" alt="" width={72} height={72} className="mb-6 rounded-2xl" />
      <h1 className="text-3xl font-bold tracking-tight text-slate-900">Reliable Tasks</h1>
      <p className="mt-2 mb-8 text-slate-600">Sign in to see your tasks.</p>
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
      <p className="mt-8 text-sm text-slate-500">Forgot your password? Ask your account manager to reset it.</p>
    </main>
  );
}
