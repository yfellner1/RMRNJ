"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { q, q1 } from "./db";
import { requireUser, requireAdmin, startSession, endSession, listUsers, userCount, requireStaff, type User } from "./auth";
import { notify, generateRecurring } from "./notify";
import { addDays, longDate, isValidDate, zonedToUtc } from "./dates";
import { getTask } from "./data";
import { MAX_DIRECT_UPLOAD, createUploadUrl, pathBelongsToTask, removeStored, storageEnabled, storedSize } from "./storage";
import { findMentions } from "./mentions";
import { STARTING_PROPERTIES } from "./seed";

export type State = { error?: string; ok?: string } | null;

const COLORS = ["#d61f4b", "#7c3aed", "#c2410c", "#1d4ed8", "#be185d", "#4d7c0f", "#b45309", "#0e7490"];
const MAX_FILE = 4.4 * 1024 * 1024;
const STATEMENTS_URL = "https://reliable-owner-statements.vercel.app/";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const ROLES = ["member", "admin", "limited"];
const refresh = () => revalidatePath("/", "layout");

/** People limited to their own tasks may only touch tasks assigned to them. */
async function mayTouch(me: User, taskId: number | null | undefined): Promise<boolean> {
  if (me.role !== "limited") return true;
  if (!taskId) return false;
  return !!(await q1("select 1 from tasks where id = $1 and assignee_id = $2", [taskId, me.id]));
}
const taskOf = async (table: "comments" | "attachments" | "checklist_items" | "reminders", id: number) =>
  (await q1<{ task_id: number }>(`select task_id from ${table} where id = $1`, [id]))?.task_id;
const log = (taskId: number, userId: number | null, text: string) =>
  q("insert into activity (task_id, user_id, text) values ($1,$2,$3)", [taskId, userId, text]);
const lines = (v: FormDataEntryValue | null, max = 50) =>
  String(v ?? "").split(/\r?\n/).map((x) => x.trim().slice(0, 300)).filter(Boolean).slice(0, max);

async function addChecklist(taskId: number, items: string[]): Promise<void> {
  if (!items.length) return;
  await q(
    `insert into checklist_items (task_id, text, position)
     select $1, t.text, t.ord + coalesce((select max(position) from checklist_items where task_id = $1), 0)
       from unnest($2::text[]) with ordinality as t(text, ord)`,
    [taskId, items],
  );
}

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
  const category = (await q1<{ id: number }>("select id from categories where id = $1", [Number(fd.get("category_id")) || 0]))?.id ?? null;
  return {
    title,
    category_id: category,
    description: str(fd, "description").slice(0, 10000),
    link_url: link || null,
    assignee_id: users.some((u) => u.id === assignee) ? assignee : null,
    due_date: isValidDate(due) ? due : null,
    property_id: propertyId,
    urgent: fd.get("urgent") === "on",
  };
}

export async function createTask(fd: FormData): Promise<{ id?: number; error?: string }> {
  const me = await requireStaff();
  const t = await parseTask(fd);
  if ("error" in t) return { error: t.error };
  const row = await q1<{ id: number }>(
    `insert into tasks (title, description, link_url, assignee_id, created_by, property_id, due_date, urgent, category_id)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
    [t.title, t.description, t.link_url, t.assignee_id, me.id, t.property_id, t.due_date, t.urgent, t.category_id],
  );
  const id = row!.id;
  await addChecklist(id, lines(fd.get("checklist")));
  await log(id, me.id, "created this task");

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
  const me = await requireStaff();
  const before = await getTask(id);
  if (!before) return { error: "This task no longer exists." };
  const t = await parseTask(fd);
  if ("error" in t) return { error: t.error };
  await q(
    `update tasks set title=$2, description=$3, link_url=$4, assignee_id=$5, property_id=$6,
            due_date=$7, urgent=$8, category_id=$9, updated_at=now() where id=$1`,
    [id, t.title, t.description, t.link_url, t.assignee_id, t.property_id, t.due_date, t.urgent, t.category_id],
  );
  const after = (await getTask(id))!;
  const changes: string[] = [];
  if (after.title !== before.title) changes.push(`renamed the task to “${after.title}”`);
  if (after.assignee_id !== before.assignee_id)
    changes.push(after.assignee_name ? `assigned this to ${after.assignee_name}` : "removed the assignee");
  if (after.due_date !== before.due_date)
    changes.push(after.due_date ? `changed the due date to ${longDate(after.due_date)}` : "removed the due date");
  if (after.property_id !== before.property_id)
    changes.push(after.property_name ? `changed the property to ${after.property_name}` : "removed the property");
  if (after.category_id !== before.category_id)
    changes.push(after.category_name ? `changed the category to ${after.category_name}` : "removed the category");
  if (after.urgent !== before.urgent) changes.push(after.urgent ? "marked this urgent" : "removed the urgent flag");
  if (after.description !== before.description || after.link_url !== before.link_url) changes.push("updated the details");
  for (const c of changes) await log(id, me.id, c);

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
  if (!(await mayTouch(me, id))) return;
  const t = await q1<{ title: string; assignee_id: number | null; created_by: number | null }>(
    `update tasks set done=$2, completed_at = case when $2 then now() end,
            completed_by = case when $2 then $3::int end, updated_at=now()
      where id=$1 and done <> $2 returning title, assignee_id, created_by`,
    [id, done, me.id],
  );
  if (t) await log(id, me.id, done ? "marked this done" : "reopened this task");
  if (t && done) {
    await notify([t.assignee_id, t.created_by], {
      actorId: me.id, taskId: id, kind: "completed",
      title: "Task completed", body: `${me.name} completed: ${t.title}`,
    });
  }
  refresh();
}

export async function setUrgent(id: number, urgent: boolean): Promise<void> {
  const me = await requireStaff();
  const t = await q1<{ title: string; assignee_id: number | null }>(
    "update tasks set urgent=$2, updated_at=now() where id=$1 and urgent <> $2 returning title, assignee_id",
    [id, urgent],
  );
  if (t) await log(id, me.id, urgent ? "marked this urgent" : "removed the urgent flag");
  if (t && urgent) {
    await notify([t.assignee_id], {
      actorId: me.id, taskId: id, kind: "urgent",
      title: "Task marked URGENT", body: `${me.name} marked this urgent: ${t.title}`,
    });
  }
  refresh();
}

export async function deleteTask(id: number): Promise<void> {
  await requireStaff();
  const files = await q<{ storage_path: string | null }>("select storage_path from attachments where task_id = $1", [id]);
  await removeStored(files.map((f) => f.storage_path));
  await q("delete from tasks where id = $1", [id]);
  refresh();
  redirect("/");
}

/* ───────────────────────── Comments, files, reminders ───────────────────────── */

export async function addComment(taskId: number, fd: FormData): Promise<State> {
  const me = await requireUser();
  if (!(await mayTouch(me, taskId))) return { error: "You can only work on tasks assigned to you." };
  const body = str(fd, "body").slice(0, 5000);
  if (!body) return { error: "Please type a comment first." };
  const task = await q1<{ title: string; assignee_id: number | null; created_by: number | null }>(
    "select title, assignee_id, created_by from tasks where id = $1",
    [taskId],
  );
  if (!task) return { error: "This task no longer exists." };
  await q("insert into comments (task_id, user_id, body) values ($1,$2,$3)", [taskId, me.id, body]);
  await log(taskId, me.id, "commented");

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
  if (!(await mayTouch(me, await taskOf("comments", id)))) return;
  await q("delete from comments where id = $1 and (user_id = $2 or $3)", [id, me.id, me.role === "admin"]);
  refresh();
}

export async function uploadAttachment(taskId: number, fd: FormData): Promise<State> {
  const me = await requireUser();
  if (!(await mayTouch(me, taskId))) return { error: "You can only work on tasks assigned to you." };
  const file = fd.get("file");
  if (!(file instanceof File) || !file.size) return { error: "No file was chosen." };
  if (file.size > MAX_FILE) return { error: `“${file.name}” is too big (the limit is 4 MB per file).` };
  if (!(await q1("select 1 from tasks where id = $1", [taskId]))) return { error: "This task no longer exists." };
  await q(
    "insert into attachments (task_id, user_id, filename, mime, size, data) values ($1,$2,$3,$4,$5,$6)",
    [taskId, me.id, file.name.slice(0, 200) || "file", file.type || "application/octet-stream",
     file.size, Buffer.from(await file.arrayBuffer())],
  );
  await log(taskId, me.id, `added the file “${file.name.slice(0, 200)}”`);
  refresh();
  return { ok: "uploaded" };
}

/** Step 1 of a large upload: get a one-time link the browser sends the file to. */
export async function startUpload(
  taskId: number,
  size: number,
): Promise<{ mode: "direct"; url: string; path: string } | { mode: "server" } | { error: string }> {
  const me = await requireUser();
  if (!(await mayTouch(me, taskId))) return { error: "You can only work on tasks assigned to you." };
  if (!storageEnabled()) return { mode: "server" };
  if (size > MAX_DIRECT_UPLOAD) return { error: "That file is too big (the limit is 50 MB per file)." };
  if (!(await q1("select 1 from tasks where id = $1", [taskId]))) return { error: "This task no longer exists." };
  try {
    return { mode: "direct", ...(await createUploadUrl(taskId)) };
  } catch (e) {
    console.error("createUploadUrl failed", e);
    // Small files can still go through the server if file storage is unavailable.
    return size <= MAX_FILE ? { mode: "server" } : { error: "File storage is not available right now. Please try again." };
  }
}

/** Step 2 of a large upload: record the file once the browser has sent it. */
export async function finishUpload(
  taskId: number,
  file: { path: string; filename: string; mime: string },
): Promise<State> {
  const me = await requireUser();
  if (!(await mayTouch(me, taskId))) return { error: "You can only work on tasks assigned to you." };
  if (!pathBelongsToTask(String(file.path), taskId)) return { error: "That upload is not valid." };
  const size = await storedSize(file.path);
  if (size === null) return { error: "The file did not finish uploading. Please try again." };
  if (!(await q1("select 1 from tasks where id = $1", [taskId]))) {
    await removeStored([file.path]);
    return { error: "This task no longer exists." };
  }
  if (await q1("select 1 from attachments where storage_path = $1", [file.path])) return { ok: "uploaded" };
  const filename = String(file.filename || "file").slice(0, 200);
  await q(
    "insert into attachments (task_id, user_id, filename, mime, size, storage_path) values ($1,$2,$3,$4,$5,$6)",
    [taskId, me.id, filename, String(file.mime || "application/octet-stream").slice(0, 100), size, file.path],
  );
  await log(taskId, me.id, `added the file “${filename}”`);
  refresh();
  return { ok: "uploaded" };
}

export async function deleteAttachment(id: number): Promise<void> {
  const me = await requireUser();
  if (!(await mayTouch(me, await taskOf("attachments", id)))) return;
  const a = await q1<{ task_id: number; filename: string; storage_path: string | null }>(
    "delete from attachments where id = $1 returning task_id, filename, storage_path",
    [id],
  );
  if (a) {
    await removeStored([a.storage_path]);
    await log(a.task_id, me.id, `removed the file “${a.filename}”`);
  }
  refresh();
}

/* ───────────────────────── Checklist ───────────────────────── */

export async function addChecklistItems(taskId: number, _prev: State, fd: FormData): Promise<State> {
  const me = await requireUser();
  if (!(await mayTouch(me, taskId))) return { error: "You can only work on tasks assigned to you." };
  const items = lines(fd.get("text"));
  if (!items.length) return { error: "Please type a step first." };
  if (!(await q1("select 1 from tasks where id = $1", [taskId]))) return { error: "This task no longer exists." };
  await addChecklist(taskId, items);
  refresh();
  return { ok: "" };
}

export async function setChecklistDone(id: number, done: boolean): Promise<void> {
  const me = await requireUser();
  if (!(await mayTouch(me, await taskOf("checklist_items", id)))) return;
  const it = await q1<{ task_id: number; text: string }>(
    "update checklist_items set done = $2 where id = $1 and done <> $2 returning task_id, text",
    [id, done],
  );
  if (it) await log(it.task_id, me.id, `${done ? "checked off" : "unchecked"} “${it.text}”`);
  refresh();
}

export async function deleteChecklistItem(id: number): Promise<void> {
  const me = await requireUser();
  if (!(await mayTouch(me, await taskOf("checklist_items", id)))) return;
  await q("delete from checklist_items where id = $1", [id]);
  refresh();
}

export async function addReminder(taskId: number, _prev: State, fd: FormData): Promise<State> {
  const me = await requireUser();
  if (!(await mayTouch(me, taskId))) return { error: "You can only work on tasks assigned to you." };
  const when = str(fd, "when"); // "YYYY-MM-DDTHH:mm" in office time
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(when);
  if (!m || !isValidDate(m[1])) return { error: "Please pick a date and time." };
  const at = zonedToUtc(m[1], Number(m[2]), Number(m[3]));
  if (at.getTime() < Date.now() - 60_000) return { error: "That time has already passed." };
  const users = await listUsers();
  const who = me.role === "limited" ? me.id : Number(fd.get("user_id")) || me.id;
  if (!users.some((u) => u.id === who)) return { error: "Please choose who to remind." };
  if (!(await q1("select 1 from tasks where id = $1", [taskId]))) return { error: "This task no longer exists." };
  await q("insert into reminders (task_id, user_id, remind_at) values ($1,$2,$3)", [taskId, who, at]);
  await log(taskId, me.id, `set a reminder for ${users.find((u) => u.id === who)!.name}`);
  refresh();
  return { ok: "Reminder set." };
}

export async function deleteReminder(id: number): Promise<void> {
  const me = await requireUser();
  if (!(await mayTouch(me, await taskOf("reminders", id)))) return;
  await q("delete from reminders where id = $1", [id]);
  refresh();
}

/* ───────────────────────── Properties ───────────────────────── */

export async function addProperties(_prev: State, fd: FormData): Promise<State> {
  await requireStaff();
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
  await requireStaff();
  const name = str(fd, "name").replace(/\s+/g, " ").slice(0, 200);
  if (!name) return { error: "Please type a name." };
  const clash = await q1("select 1 from properties where lower(name) = lower($1) and id <> $2", [name, id]);
  if (clash) return { error: "Another property already has that name." };
  await q("update properties set name = $2 where id = $1", [id, name]);
  refresh();
  return { ok: "Saved." };
}

export async function setPropertyArchived(id: number, archived: boolean): Promise<void> {
  await requireStaff();
  await q("update properties set archived = $2 where id = $1", [id, archived]);
  refresh();
}

const cleanPhone = (v: string) => v.replace(/^(phone|mobile|cell|tel)\s*:\s*/i, "").trim().slice(0, 40);

export async function addContact(propertyId: number, _prev: State, fd: FormData): Promise<State> {
  await requireStaff();
  const name = str(fd, "name").slice(0, 120);
  if (!name) return { error: "Please type the owner’s name." };
  if (!(await q1("select 1 from properties where id = $1", [propertyId]))) return { error: "This property no longer exists." };
  await q("insert into property_contacts (property_id, name, phone) values ($1,$2,$3)", [
    propertyId, name, cleanPhone(str(fd, "phone")) || null,
  ]);
  refresh();
  return { ok: "Added." };
}

export async function deleteContact(id: number): Promise<void> {
  await requireStaff();
  await q("delete from property_contacts where id = $1", [id]);
  refresh();
}

/**
 * Paste-in import of owners. One property per line:
 *   Property name | Owner name | Phone | Second owner | Phone
 * Running it again replaces the owners of the properties listed.
 */
export async function importOwners(_prev: State, fd: FormData): Promise<State> {
  await requireStaff();
  const rows = String(fd.get("rows") ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 1000);
  if (!rows.length) return { error: "Please paste the list first." };
  let properties = 0, owners = 0;
  for (const row of rows) {
    const cells = row.split(/\s*[|\t]\s*/).map((c) => c.trim());
    const propertyId = await findOrCreateProperty(cells[0] ?? "");
    if (!propertyId) continue;
    const contacts: [string, string | null][] = [];
    for (let i = 1; i < cells.length; i += 2) {
      if (cells[i]) contacts.push([cells[i].slice(0, 120), cleanPhone(cells[i + 1] ?? "") || null]);
    }
    if (!contacts.length) continue;
    await q("delete from property_contacts where property_id = $1", [propertyId]);
    for (const [name, phone] of contacts) {
      await q("insert into property_contacts (property_id, name, phone) values ($1,$2,$3)", [propertyId, name, phone]);
      owners++;
    }
    properties++;
  }
  if (!properties) return { error: "Nothing could be read. Use: Property | Owner name | Phone" };
  refresh();
  return { ok: `Saved ${owners} owner${owners === 1 ? "" : "s"} for ${properties} propert${properties === 1 ? "y" : "ies"}.` };
}

/* ───────────────────────── Categories ───────────────────────── */

export async function addCategory(_prev: State, fd: FormData): Promise<State> {
  await requireStaff();
  const name = str(fd, "name").replace(/\s+/g, " ").slice(0, 40);
  if (!name) return { error: "Please type a category name." };
  if (await q1("select 1 from categories where lower(name) = lower($1)", [name])) return { error: "That category already exists." };
  const n = (await q1<{ n: number }>("select count(*) as n from categories"))!.n;
  await q("insert into categories (name, color) values ($1,$2)", [name, COLORS[(n + 2) % COLORS.length]]);
  refresh();
  return { ok: `Added “${name}”.` };
}

export async function renameCategory(id: number, _prev: State, fd: FormData): Promise<State> {
  await requireStaff();
  const name = str(fd, "name").replace(/\s+/g, " ").slice(0, 40);
  if (!name) return { error: "Please type a name." };
  if (await q1("select 1 from categories where lower(name) = lower($1) and id <> $2", [name, id])) {
    return { error: "Another category already has that name." };
  }
  await q("update categories set name = $2 where id = $1", [id, name]);
  refresh();
  return { ok: "Saved." };
}

export async function deleteCategory(id: number): Promise<void> {
  await requireStaff();
  await q("delete from categories where id = $1", [id]);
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
  const access = str(fd, "access");
  const n = await userCount();
  await q("insert into users (username, name, role, password_hash, color) values ($1,$2,$3,$4,$5)", [
    username, name, ROLES.includes(access) ? access : "member", await bcrypt.hash(password, 10),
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

/** Change what a person can see and do. You cannot change your own. */
export async function setUserAccess(id: number, _prev: State, fd: FormData): Promise<State> {
  const me = await requireAdmin();
  const access = str(fd, "access");
  if (id === me.id || !ROLES.includes(access)) return { error: "That could not be changed." };
  await q("update users set role = $2 where id = $1", [id, access]);
  refresh();
  return { ok: "Saved." };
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
  const me = await requireStaff();
  const t = await parseTask(fd);
  if ("error" in t) return { error: t.error };
  const day = Number(fd.get("day_of_month"));
  if (!Number.isInteger(day) || day < 1 || day > 31) return { error: "Please choose a day of the month (1–31)." };
  const checklist = lines(fd.get("checklist")).join("\n");
  if (id) {
    await q(
      `update recurring set title=$2, description=$3, link_url=$4, assignee_id=$5, property_id=$6,
              day_of_month=$7, urgent=$8, category_id=$9, checklist=$10 where id=$1`,
      [id, t.title, t.description, t.link_url, t.assignee_id, t.property_id, day, t.urgent, t.category_id, checklist],
    );
  } else {
    await q(
      `insert into recurring (title, description, link_url, assignee_id, property_id, day_of_month, urgent, created_by, category_id, checklist)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [t.title, t.description, t.link_url, t.assignee_id, t.property_id, day, t.urgent, me.id, t.category_id, checklist],
    );
  }
  await generateRecurring();
  refresh();
  redirect("/more/recurring");
}

export async function setRecurringActive(id: number, active: boolean): Promise<void> {
  await requireStaff();
  await q("update recurring set active = $2 where id = $1", [id, active]);
  if (active) await generateRecurring();
  refresh();
}

export async function deleteRecurring(id: number): Promise<void> {
  await requireStaff();
  await q("delete from recurring where id = $1", [id]);
  refresh();
  redirect("/more/recurring");
}
