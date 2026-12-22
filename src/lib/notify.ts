import "server-only";
import * as webpush from "web-push";
import { q } from "./db";
import { today, hourNow, addDays, monthlyDue } from "./dates";

type Note = {
  actorId?: number | null;
  taskId?: number | null;
  kind: "assigned" | "mention" | "comment" | "completed" | "urgent" | "reminder" | "digest";
  title: string;
  body: string;
};

let vapidReady: boolean | undefined;
function pushEnabled(): boolean {
  if (vapidReady === undefined) {
    const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const priv = process.env.VAPID_PRIVATE_KEY;
    vapidReady = !!(pub && priv);
    if (vapidReady) {
      webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@example.com", pub!, priv!);
    }
  }
  return vapidReady;
}

async function sendPush(userIds: number[], note: Note): Promise<void> {
  if (!userIds.length || !pushEnabled()) return;
  const subs = await q<{ id: number; endpoint: string; p256dh: string; auth: string }>(
    "select id, endpoint, p256dh, auth from push_subs where user_id = any($1)",
    [userIds],
  );
  const payload = JSON.stringify({
    title: note.title,
    body: note.body,
    url: note.taskId ? `/tasks/${note.taskId}` : "/",
    tag: note.taskId ? `task-${note.taskId}-${note.kind}` : note.kind,
  });
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          payload,
        );
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await q("delete from push_subs where id = $1", [s.id]);
      }
    }),
  );
}

/** Record an in-app notification for each user (never the person who did it) and push it to their phone. */
export async function notify(userIds: (number | null | undefined)[], note: Note): Promise<void> {
  const ids = [...new Set(userIds.filter((id): id is number => !!id && id !== note.actorId))];
  if (!ids.length) return;
  await q(
    `insert into notifications (user_id, actor_id, task_id, kind, body)
     select u, $2, $3, $4, $5 from unnest($1::int[]) as u`,
    [ids, note.actorId ?? null, note.taskId ?? null, note.kind, note.body],
  );
  try {
    await sendPush(ids, note);
  } catch (e) {
    console.error("push failed", e);
  }
}

/** Send any reminders whose time has come. */
export async function processReminders(): Promise<number> {
  const due = await q<{ id: number; task_id: number; user_id: number; title: string; done: boolean }>(
    `update reminders r set sent_at = now()
       from tasks t
      where t.id = r.task_id and r.sent_at is null and r.remind_at <= now()
  returning r.id, r.task_id, r.user_id, t.title, t.done`,
  );
  for (const r of due) {
    if (r.done) continue;
    await notify([r.user_id], {
      taskId: r.task_id,
      kind: "reminder",
      title: "Reminder",
      body: `Reminder: ${r.title}`,
    });
  }
  return due.length;
}

/** Create this month's (or next month's) copy of each repeating task, 5 days before it is due. */
export async function generateRecurring(): Promise<number> {
  const LEAD_DAYS = 5;
  const t = today();
  const [y, m] = t.split("-").map(Number);
  const rules = await q<{
    id: number; title: string; description: string; link_url: string | null;
    assignee_id: number | null; property_id: number | null; day_of_month: number;
    urgent: boolean; created_by: number | null; created_on: string;
    category_id: number | null; checklist: string;
  }>(
    `select *, (created_at at time zone 'America/New_York')::date as created_on
       from recurring where active`,
  );
  let made = 0;
  for (const r of rules) {
    const months = [
      [y, m],
      m === 12 ? [y + 1, 1] : [y, m + 1],
    ];
    for (const [yy, mm] of months) {
      const due = monthlyDue(yy, mm, r.day_of_month);
      if (due < r.created_on) continue; // never back-fill before the rule existed
      if (t < addDays(due, -LEAD_DAYS)) continue; // too early
      const period = due.slice(0, 7);
      const rows = await q<{ id: number }>(
        `insert into tasks (title, description, link_url, assignee_id, created_by, property_id,
                            due_date, urgent, recurring_id, period, category_id)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         on conflict (recurring_id, period) do nothing returning id`,
        [r.title, r.description, r.link_url, r.assignee_id, r.created_by, r.property_id,
         due, r.urgent, r.id, period, r.category_id],
      );
      if (rows[0]) {
        made++;
        const steps = r.checklist.split("\n").map((x) => x.trim()).filter(Boolean);
        if (steps.length) {
          await q(
            `insert into checklist_items (task_id, text, position)
             select $1, t.text, t.ord from unnest($2::text[]) with ordinality as t(text, ord)`,
            [rows[0].id, steps],
          );
        }
        await q("insert into activity (task_id, text) values ($1, 'Created automatically (monthly task)')", [rows[0].id]);
        await notify([r.assignee_id], {
          taskId: rows[0].id,
          kind: "assigned",
          title: "Monthly task",
          body: `Monthly task is ready: ${r.title}`,
        });
      }
    }
  }
  return made;
}

/** Once each morning, tell each person what is due today / overdue. */
export async function morningDigest(): Promise<number> {
  if (hourNow() < 8) return 0;
  const t = today();
  const rows = await q<{ id: number; due_today: number; overdue: number }>(
    `with claimed as (
       update users set last_digest = $1
        where active and (last_digest is null or last_digest < $1) returning id)
     select c.id,
            count(*) filter (where t.due_date = $1) as due_today,
            count(*) filter (where t.due_date < $1) as overdue
       from claimed c join tasks t on t.assignee_id = c.id and not t.done and t.due_date <= $1
      group by c.id`,
    [t],
  );
  for (const r of rows) {
    const parts = [];
    if (r.due_today) parts.push(`${r.due_today} due today`);
    if (r.overdue) parts.push(`${r.overdue} overdue`);
    await notify([r.id], {
      kind: "digest",
      title: "Your tasks today",
      body: `You have ${parts.join(" and ")}.`,
    });
  }
  return rows.length;
}

/**
 * Housekeeping that the scheduled job runs every few minutes. It is also run
 * (at most once a minute) when someone opens the app, as a safety net.
 */
const g = globalThis as unknown as { __rmrLastRun?: number };
export async function runHousekeeping(force = false) {
  if (!force && g.__rmrLastRun && Date.now() - g.__rmrLastRun < 60_000) return null;
  g.__rmrLastRun = Date.now();
  const recurring = await generateRecurring();
  const reminders = await processReminders();
  const digests = await morningDigest();
  return { recurring, reminders, digests };
}
