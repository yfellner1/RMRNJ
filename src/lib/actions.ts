"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { q, q1 } from "./db";
import { requireUser, requireAdmin, startSession, endSession, listUsers, userCount } from "./auth";
import { notify, generateRecurring } from "./notify";
import { addDays, isValidDate, zonedToUtc } from "./dates";
import { findMentions } from "./mentions";
import { STARTING_PROPERTIES } from "./seed";

export type State = { error?: string; ok?: string } | null;

const COLORS = ["#d61f4b", "#7c3aed", "#c2410c", "#1d4ed8", "#be185d", "#4d7c0f", "#b45309", "#0e7490"];
const MAX_FILE = 4.4 * 1024 * 1024;
const STATEMENTS_URL = "https://reliable-owner-statements.vercel.app/";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const refresh = () => revalidatePath("/", "layout");

/* ───────────────────────── Sign in / setup ───────────────────────── */

export async function loginAction(_prev: State, fd: FormData): Promise<State> {
  const username = str(fd, "username").toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!username || !password) return { error: "Please enter your username and password." };
  const u = await q1<{ id: number; password_hash: string; active: boolean; locked: boolean }>(
    `select id, password_hash, active, coalesce(locked_until > now(), false) as locked
       from users where username = $1`,
    [username],
  );
  if (u?.locked) return { error: "Too many tries. Please wait 10 minutes and try again." };
  // Always run a hash comparison so response time does not reveal valid usernames.
  const ok = await bcrypt.compare(password, u?.password_hash ?? "$2b$10$CwTycUXWue0Thq9StjUM0uJ8rT0aQ1bq0dZ1l0x0r5wW8w8w8w8w8");
  if (!u || !u.active || !ok) {
    if (u) {
      await q(
        `update users set failed_logins = failed_logins + 1,
                locked_until = case when failed_logins + 1 >= 8 then now() + interval '10 minutes' end
          where id = $1`,
        [u.id],
      );
    }
    return { error: "That username or password is not right. Please try again." };
  }
  await q("update users set failed_logins = 0, locked_until = null where id = $1", [u.id]);
  await startSession(u.id);
  redirect("/");
}

export async function logoutAction(): Promise<void> {
  await endSession();
  redirect("/login");
}

function checkPassword(pw: string): string | null {
  return pw.length < 6 ? "Passwords must be at least 6 characters." : null;
}
function checkUsername(u: string): string | null {
  return /^[a-z0-9._-]{2,30}$/.test(u) ? null : "Usernames can use letters, numbers, dots and dashes (no spaces).";
}

export async function setupAction(_prev: State, fd: FormData): Promise<State> {
  if ((await userCount()) > 0) redirect("/login");
  if (process.env.SETUP_CODE && str(fd, "code") !== process.env.SETUP_CODE) {
    return { error: "The setup code is not right." };
  }
  const people = [0, 1, 2].map((i) => ({
    name: str(fd, `name_${i}`),
    username: str(fd, `username_${i}`).toLowerCase(),
    password: String(fd.get(`password_${i}`) ?? ""),
    role: i === 0 ? "admin" : "member",
  }));
  for (const p of people) {
    if (!p.name) return { error: "Please fill in every name." };
    const bad = checkUsername(p.username) || checkPassword(p.password);
    if (bad) return { error: `${p.name}: ${bad}` };
  }
  if (new Set(people.map((p) => p.username)).size !== people.length) {
    return { error: "Each person needs a different username." };
  }
  const ids: number[] = [];
  for (const [i, p] of people.entries()) {
    const row = await q1<{ id: number }>(
      "insert into users (username, name, role, password_hash, color) values ($1,$2,$3,$4,$5) returning id",
      [p.username, p.name, p.role, await bcrypt.hash(p.password, 10), COLORS[i]],
    );
    ids.push(row!.id);
  }
  for (const [name, town] of STARTING_PROPERTIES) {
    await q("insert into properties (name, town) values ($1,$2) on conflict do nothing", [name, town]);
  }
  // The monthly landlord-statements task, assigned to the account manager.
  await q(
    `insert into recurring (title, description, link_url, assignee_id, day_of_month, created_by)
     values ($1,$2,$3,$4,5,$5)`,
    [
      "Generate landlord statements",
      "Create this month's landlord (owner) statements using the statements tool.",
      STATEMENTS_URL,
      ids[2],
      ids[0],
    ],
  );
  await startSession(ids[0]);
  redirect("/");
}

/* ───────────────────────── Tasks ───────────────────────── */

async function findOrCreateProperty(name: string): Promise<number | null> {
  const clean = name.replace(/\s+/g, " ").trim().slice(0, 200);
  if (!clean) return null;
  const row = await q1<{ id: number }>(
    `insert into properties (name) values ($1)
     on conflict (lower(name)) do update set archived = false returning id`,
    [clean],
  );
  return row!.id;
}

async function parseTask(fd: FormData) {
  const title = str(fd, "title").slice(0, 300);
  if (!title) return { error: "Please type what needs to be done." } as const;
  let link = str(fd, "link_url");
  if (link && !/^https?:\/\//i.test(link)) link = "https://" + link;
  if (link) {
    try {
      new URL(link);
    } catch {
      return { error: "That link does not look right." } as const;
    }
  }
  const users = await listUsers();
  const assignee = Number(fd.get("assignee_id")) || null;
  const due = str(fd, "due_date");
  let propertyId: number | null = null;
  const prop = str(fd, "property_id");
  if (prop === "new") propertyId = await findOrCreateProperty(str(fd, "new_property"));
  else if (prop) {
    propertyId = (await q1<{ id: number }>("select id from properties where id = $1", [Number(prop) || 0]))?.id ?? null;
  }
  return {
    title,
    description: str(fd, "description").slice(0, 10000),
    link_url: link || null,
    assignee_id: users.some((u) => u.id === assignee) ? assignee : null,
    due_date: isValidDate(due) ? due : null,
    property_id: propertyId,
    urgent: fd.get("urgent") === "on",
  };
}

export async function createTask(fd: FormData): Promise<{ id?: number; error?: string }> {
  const me = await requireUser();
  const t = await parseTask(fd);
  if ("error" in t) return { error: t.error };
  const row = await q1<{ id: number }>(
    `insert into tasks (title, description, link_url, assignee_id, created_by, property_id, due_date, urgent)
     values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
    [t.title, t.description, t.link_url, t.assignee_id, me.id, t.property_id, t.due_date, t.urgent],
  );
  const id = row!.id;

  const reminder = str(fd, "reminder");
  if (t.due_date && (reminder === "morning" || reminder === "daybefore")) {
    const at = zonedToUtc(reminder === "morning" ? t.due_date : addDays(t.due_date, -1), 9);
    if (at.getTime() > Date.now()) {
      await q("insert into reminders (task_id, user_id, remind_at) values ($1,$2,$3)", [
        id, t.assignee_id ?? me.id, at,
      ]);
    }
  }
  await notify([t.assignee_id], {
    actorId: me.id,
    taskId: id,
    kind: "assigned",
    title: t.urgent ? "URGENT — new task for you" : "New task for you",
    body: `${me.name} gave you a task: ${t.title}`,
  });
  refresh();
  return { id };
}

export async function updateTask(id: number, fd: FormData): Promise<{ id?: number; error?: string }> {
  const me = await requireUser();
  const before = await q1<{ assignee_id: number | null; urgent: boolean }>(
    "select assignee_id, urgent from tasks where id = $1",
    [id],
  );
  if (!before) return { error: "This task no longer exists." };
  const t = await parseTask(fd);
  if ("error" in t) return { error: t.error };
  await q(
    `update tasks set title=$2, description=$3, link_url=$4, assignee_id=$5, property_id=$6,
            due_date=$7, urgent=$8, updated_at=now() where id=$1`,
    [id, t.title, t.description, t.link_url, t.assignee_id, t.property_id, t.due_date, t.urgent],
  );
  if (t.assignee_id !== before.assignee_id) {
    await notify([t.assignee_id], {
      actorId: me.id, taskId: id, kind: "assigned",
      title: t.urgent ? "URGENT — new task for you" : "New task for you",
      body: `${me.name} gave you a task: ${t.title}`,
    });
  } else if (t.urgent && !before.urgent) {
    await notify([t.assignee_id], {
      actorId: me.id, taskId: id, kind: "urgent",
      title: "Task marked URGENT", body: `${me.name} marked this urgent: ${t.title}`,
    });
  }
  refresh();
  return { id };
}

export async function setDone(id: number, done: boolean): Promise<void> {
  const me = await requireUser();
  const t = await q1<{ title: string; assignee_id: number | null; created_by: number | null }>(
    `update tasks set done=$2, completed_at = case when $2 then now() end,
            completed_by = case when $2 then $3::int end, updated_at=now()
      where id=$1 and done <> $2 returning title, assignee_id, created_by`,
    [id, done, me.id],
  );
  if (t && done) {
    await notify([t.assignee_id, t.created_by], {
      actorId: me.id, taskId: id, kind: "completed",
      title: "Task completed", body: `${me.name} completed: ${t.title}`,
    });
  }
  refresh();
}

export async function setUrgent(id: number, urgent: boolean): Promise<void> {
  const me = await requireUser();
  const t = await q1<{ title: string; assignee_id: number | null }>(
    "update tasks set urgent=$2, updated_at=now() where id=$1 and urgent <> $2 returning title, assignee_id",
    [id, urgent],
  );
  if (t && urgent) {
    await notify([t.assignee_id], {
      actorId: me.id, taskId: id, kind: "urgent",
      title: "Task marked URGENT", body: `${me.name} marked this urgent: ${t.title}`,
    });
  }
  refresh();
}

export async function deleteTask(id: number): Promise<void> {
  await requireUser();
  await q("delete from tasks where id = $1", [id]);
  refresh();
  redirect("/");
}

/* ───────────────────────── Comments, files, reminders ───────────────────────── */

export async function addComment(taskId: number, fd: FormData): Promise<State> {
  const me = await requireUser();
  const body = str(fd, "body").slice(0, 5000);
  if (!body) return { error: "Please type a comment first." };
  const task = await q1<{ title: string; assignee_id: number | null; created_by: number | null }>(
    "select title, assignee_id, created_by from tasks where id = $1",
    [taskId],
  );
  if (!task) return { error: "This task no longer exists." };
  await q("insert into comments (task_id, user_id, body) values ($1,$2,$3)", [taskId, me.id, body]);

  const mentioned = findMentions(body, await listUsers());
  const earlier = await q<{ user_id: number }>(
    "select distinct user_id from comments where task_id = $1 and user_id is not null",
    [taskId],
  );
  const followers = [task.assignee_id, task.created_by, ...earlier.map((r) => r.user_id)].filter(
    (id) => !mentioned.includes(id as number),
  );
  const short = body.length > 120 ? body.slice(0, 117) + "…" : body;
  await notify(mentioned, {
    actorId: me.id, taskId, kind: "mention",
    title: `${me.name} tagged you`, body: `${me.name} tagged you on “${task.title}”: ${short}`,
  });
  await notify(followers, {
    actorId: me.id, taskId, kind: "comment",
    title: `${me.name} commented`, body: `${me.name} commented on “${task.title}”: ${short}`,
  });
  refresh();
  return { ok: "sent" };
}

export async function deleteComment(id: number): Promise<void> {
  const me = await requireUser();
  await q("delete from comments where id = $1 and (user_id = $2 or $3)", [id, me.id, me.role === "admin"]);
  refresh();
}

export async function uploadAttachment(taskId: number, fd: FormData): Promise<State> {
  const me = await requireUser();
  const file = fd.get("file");
  if (!(file instanceof File) || !file.size) return { error: "No file was chosen." };
  if (file.size > MAX_FILE) return { error: `“${file.name}” is too big (the limit is 4 MB per file).` };
  if (!(await q1("select 1 from tasks where id = $1", [taskId]))) return { error: "This task no longer exists." };
  await q(
    "insert into attachments (task_id, user_id, filename, mime, size, data) values ($1,$2,$3,$4,$5,$6)",
    [taskId, me.id, file.name.slice(0, 200) || "file", file.type || "application/octet-stream",
     file.size, Buffer.from(await file.arrayBuffer())],
  );
  refresh();
  return { ok: "uploaded" };
}

export async function deleteAttachment(id: number): Promise<void> {
  await requireUser();
  await q("delete from attachments where id = $1", [id]);
  refresh();
}

export async function addReminder(taskId: number, _prev: State, fd: FormData): Promise<State> {
  const me = await requireUser();
  const when = str(fd, "when"); // "YYYY-MM-DDTHH:mm" in office time
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(when);
  if (!m || !isValidDate(m[1])) return { error: "Please pick a date and time." };
  const at = zonedToUtc(m[1], Number(m[2]), Number(m[3]));
  if (at.getTime() < Date.now() - 60_000) return { error: "That time has already passed." };
  const users = await listUsers();
  const who = Number(fd.get("user_id")) || me.id;
  if (!users.some((u) => u.id === who)) return { error: "Please choose who to remind." };
  if (!(await q1("select 1 from tasks where id = $1", [taskId]))) return { error: "This task no longer exists." };
  await q("insert into reminders (task_id, user_id, remind_at) values ($1,$2,$3)", [taskId, who, at]);
  refresh();
  return { ok: "Reminder set." };
}

export async function deleteReminder(id: number): Promise<void> {
  await requireUser();
  await q("delete from reminders where id = $1", [id]);
  refresh();
}

/* ───────────────────────── Properties ───────────────────────── */

export async function addProperties(_prev: State, fd: FormData): Promise<State> {
  await requireUser();
  const names = String(fd.get("names") ?? "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 500);
  if (!names.length) return { error: "Please type a property name." };
  for (const n of names) await findOrCreateProperty(n);
  refresh();
  return { ok: names.length === 1 ? `Added “${names[0]}”.` : `Added ${names.length} properties.` };
}

export async function renameProperty(id: number, _prev: State, fd: FormData): Promise<State> {
  await requireUser();
  const name = str(fd, "name").replace(/\s+/g, " ").slice(0, 200);
  if (!name) return { error: "Please type a name." };
  const clash = await q1("select 1 from properties where lower(name) = lower($1) and id <> $2", [name, id]);
  if (clash) return { error: "Another property already has that name." };
  await q("update properties set name = $2 where id = $1", [id, name]);
  refresh();
  return { ok: "Saved." };
}

export async function setPropertyArchived(id: number, archived: boolean): Promise<void> {
  await requireUser();
  await q("update properties set archived = $2 where id = $1", [id, archived]);
  refresh();
}

/* ───────────────────────── Notifications ───────────────────────── */

export async function markAllRead(): Promise<void> {
  const me = await requireUser();
  await q("update notifications set read_at = now() where user_id = $1 and read_at is null", [me.id]);
  refresh();
}

export async function savePushSub(sub: { endpoint: string; keys: { p256dh: string; auth: string } }): Promise<void> {
  const me = await requireUser();
  if (!sub?.endpoint?.startsWith("https://") || !sub.keys?.p256dh || !sub.keys?.auth) return;
  await q(
    `insert into push_subs (user_id, endpoint, p256dh, auth) values ($1,$2,$3,$4)
     on conflict (endpoint) do update set user_id = $1, p256dh = $3, auth = $4`,
    [me.id, sub.endpoint, sub.keys.p256dh, sub.keys.auth],
  );
}

export async function removePushSub(endpoint: string): Promise<void> {
  const me = await requireUser();
  await q("delete from push_subs where endpoint = $1 and user_id = $2", [endpoint, me.id]);
}

export async function sendTestPush(): Promise<void> {
  const me = await requireUser();
  await notify([me.id], { kind: "digest", title: "It works!", body: "Notifications are turned on for this device." });
  refresh();
}

/* ───────────────────────── People ───────────────────────── */

export async function addUser(_prev: State, fd: FormData): Promise<State> {
  await requireAdmin();
  const name = str(fd, "name");
  const username = str(fd, "username").toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!name) return { error: "Please type a name." };
  const bad = checkUsername(username) || checkPassword(password);
  if (bad) return { error: bad };
  if (await q1("select 1 from users where username = $1", [username])) {
    return { error: "Someone already has that username." };
  }
  const n = await userCount();
  await q("insert into users (username, name, role, password_hash, color) values ($1,$2,$3,$4,$5)", [
    username, name, fd.get("admin") === "on" ? "admin" : "member", await bcrypt.hash(password, 10),
    COLORS[n % COLORS.length],
  ]);
  refresh();
  return { ok: `${name} can now sign in with the username “${username}”.` };
}

export async function resetPassword(id: number, _prev: State, fd: FormData): Promise<State> {
  await requireAdmin();
  const password = String(fd.get("password") ?? "");
  const bad = checkPassword(password);
  if (bad) return { error: bad };
  await q("update users set password_hash = $2, failed_logins = 0, locked_until = null where id = $1", [
    id, await bcrypt.hash(password, 10),
  ]);
  return { ok: "Password changed." };
}

export async function setUserActive(id: number, active: boolean): Promise<void> {
  const me = await requireAdmin();
  if (id === me.id) return;
  await q("update users set active = $2 where id = $1", [id, active]);
  if (!active) await q("delete from push_subs where user_id = $1", [id]);
  refresh();
}

export async function changeMyPassword(_prev: State, fd: FormData): Promise<State> {
  const me = await requireUser();
  const current = String(fd.get("current") ?? "");
  const password = String(fd.get("password") ?? "");
  const row = await q1<{ password_hash: string }>("select password_hash from users where id = $1", [me.id]);
  if (!row || !(await bcrypt.compare(current, row.password_hash))) {
    return { error: "Your current password is not right." };
  }
  const bad = checkPassword(password);
  if (bad) return { error: bad };
  await q("update users set password_hash = $2 where id = $1", [me.id, await bcrypt.hash(password, 10)]);
  return { ok: "Your password was changed." };
}

/* ───────────────────────── Repeating tasks ───────────────────────── */

export async function saveRecurring(id: number | null, _prev: State, fd: FormData): Promise<State> {
  const me = await requireUser();
  const t = await parseTask(fd);
  if ("error" in t) return { error: t.error };
  const day = Number(fd.get("day_of_month"));
  if (!Number.isInteger(day) || day < 1 || day > 31) return { error: "Please choose a day of the month (1–31)." };
  if (id) {
    await q(
      `update recurring set title=$2, description=$3, link_url=$4, assignee_id=$5, property_id=$6,
              day_of_month=$7, urgent=$8 where id=$1`,
      [id, t.title, t.description, t.link_url, t.assignee_id, t.property_id, day, t.urgent],
    );
  } else {
    await q(
      `insert into recurring (title, description, link_url, assignee_id, property_id, day_of_month, urgent, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [t.title, t.description, t.link_url, t.assignee_id, t.property_id, day, t.urgent, me.id],
    );
  }
  await generateRecurring();
  refresh();
  redirect("/more/recurring");
}

export async function setRecurringActive(id: number, active: boolean): Promise<void> {
  await requireUser();
  await q("update recurring set active = $2 where id = $1", [id, active]);
  if (active) await generateRecurring();
  refresh();
}

export async function deleteRecurring(id: number): Promise<void> {
  await requireUser();
  await q("delete from recurring where id = $1", [id]);
  refresh();
  redirect("/more/recurring");
}
