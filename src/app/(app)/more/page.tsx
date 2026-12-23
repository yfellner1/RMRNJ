import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { changeMyPassword, logoutAction } from "@/lib/actions";
import { ActionForm, SubmitButton } from "@/components/forms";
import { PushToggle } from "@/components/push-toggle";
import { Avatar, Icon, PageHeader } from "@/components/ui";

export default async function MorePage() {
  const me = await requireUser();
  return (
    <>
      <PageHeader title="More" />
      <div className="space-y-8">
        <div className="card flex items-center gap-4 p-5">
          <Avatar name={me.name} color={me.color} size={52} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-lg font-bold text-slate-900">{me.name}</div>
            <div className="text-sm text-slate-500">Username: {me.username}</div>
          </div>
        </div>

        {me.role !== "limited" && <nav className="card divide-y divide-slate-100" aria-label="Settings">
          <MenuLink href="/more/recurring" icon="repeat" label="Repeating tasks" hint="Tasks that come back every month" />
          <MenuLink href="/more/categories" icon="tag" label="Categories" hint="Maintenance, Leasing, Accounting…" />
          {me.role === "admin" && <MenuLink href="/more/people" icon="people" label="People" hint="Add people and reset passwords" />}
        </nav>}

        <section>
          <h2 className="section-title mb-3 px-1">Notifications on this device</h2>
          <div className="card p-5">
            <p className="mb-4 text-slate-700">
              Get a notification when you are given a task, tagged in a comment, or a reminder is due.
            </p>
            <PushToggle />
          </div>
        </section>

        <section>
          <h2 className="section-title mb-3 px-1">Put this app on your phone</h2>
          <div className="card space-y-4 p-5 text-slate-700">
            <div>
              <p className="font-bold text-slate-900">iPhone (Safari)</p>
              <ol className="mt-1 list-decimal space-y-1 pl-5">
                <li>Tap the <strong>Share</strong> button (the square with an arrow).</li>
                <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                <li>Tap <strong>Add</strong>. Then open “Tasks” from your Home Screen.</li>
              </ol>
            </div>
            <div>
              <p className="font-bold text-slate-900">Android (Chrome)</p>
              <ol className="mt-1 list-decimal space-y-1 pl-5">
                <li>Tap the <strong>⋮</strong> menu at the top right.</li>
                <li>Tap <strong>Add to Home screen</strong> or <strong>Install app</strong>.</li>
              </ol>
            </div>
          </div>
        </section>

        <section>
          <h2 className="section-title mb-3 px-1">Change my password</h2>
          <ActionForm action={changeMyPassword} className="card space-y-4 p-5">
            <div>
              <label className="label" htmlFor="current">Current password</label>
              <input id="current" name="current" type="password" className="input" autoComplete="current-password" required />
            </div>
            <div>
              <label className="label" htmlFor="password">New password</label>
              <input id="password" name="password" type="password" className="input" autoComplete="new-password" minLength={6} required />
            </div>
            <SubmitButton className="btn w-full">Change password</SubmitButton>
          </ActionForm>
        </section>

        <form action={logoutAction}>
          <SubmitButton className="btn w-full" pendingText="Signing out…">Sign out</SubmitButton>
        </form>
      </div>
    </>
  );
}

function MenuLink({ href, icon, label, hint }: { href: string; icon: string; label: string; hint: string }) {
  return (
    <Link href={href} className="flex items-center gap-4 px-4 py-4">
      <Icon name={icon} size={22} className="shrink-0 text-slate-500" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-slate-900">{label}</span>
        <span className="block text-sm text-slate-500">{hint}</span>
      </span>
      <Icon name="chevron" size={18} className="shrink-0 text-slate-300" />
    </Link>
  );
}
