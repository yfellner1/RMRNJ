import { redirect } from "next/navigation";
import { getUser, userCount } from "@/lib/auth";
import { unreadCount } from "@/lib/data";
import { runHousekeeping } from "@/lib/notify";
import { Nav } from "@/components/nav";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  if (!user) redirect((await userCount()) === 0 ? "/setup" : "/login");
  // Safety net in case the scheduled job is late: create monthly tasks, send due reminders.
  await runHousekeeping().catch((e) => console.error("housekeeping failed", e));
  const unread = await unreadCount(user.id);
  return (
    <div className="min-h-dvh md:pl-60">
      <Nav unread={unread} userName={user.name} limited={user.role === "limited"} />
      <main className="mx-auto max-w-2xl px-4 pt-6 pb-32 md:px-8 md:pt-10 md:pb-16">{children}</main>
    </div>
  );
}
