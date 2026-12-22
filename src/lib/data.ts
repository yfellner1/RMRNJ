import "server-only";
import { q, q1 } from "./db";

export type TaskRow = {
  id: number;
  title: string;
  description: string;
  link_url: string | null;
  assignee_id: number | null;
  assignee_name: string | null;
  assignee_color: string | null;
  created_by: number | null;
  creator_name: string | null;
  property_id: number | null;
  property_name: string | null;
  due_date: string | null;
  urgent: boolean;
  done: boolean;
  completed_at: Date | null;
  completer_name: string | null;
  recurring_id: number | null;
  created_at: Date;
  comment_count: number;
  attachment_count: number;
};

const TASK_SELECT = `
  select t.id, t.title, t.description, t.link_url, t.assignee_id, a.name as assignee_name,
         a.color as assignee_color, t.created_by, c.name as creator_name, t.property_id,
         p.name as property_name, t.due_date, t.urgent, t.done, t.completed_at,
         cb.name as completer_name, t.recurring_id, t.created_at,
         (select count(*) from comments x where x.task_id = t.id) as comment_count,
         (select count(*) from attachments x where x.task_id = t.id) as attachment_count
    from tasks t
    left join users a on a.id = t.assignee_id
    left join users c on c.id = t.created_by
    left join users cb on cb.id = t.completed_by
    left join properties p on p.id = t.property_id`;

export async function listTasks(f: {
  assigneeId?: number;
  propertyId?: number;
  done: boolean;
  search?: string;
}): Promise<TaskRow[]> {
  const where = ["t.done = $1"];
  const params: unknown[] = [f.done];
  if (f.assigneeId) {
    params.push(f.assigneeId);
    where.push(`t.assignee_id = $${params.length}`);
  }
  if (f.propertyId) {
    params.push(f.propertyId);
    where.push(`t.property_id = $${params.length}`);
  }
  if (f.search) {
    params.push(`%${f.search.replace(/[%_\\]/g, "\\$&")}%`);
    where.push(`(t.title ilike $${params.length} or t.description ilike $${params.length} or p.name ilike $${params.length})`);
  }
  const order = f.done
    ? "t.completed_at desc nulls last limit 200"
    : "t.due_date asc nulls last, t.urgent desc, t.created_at asc";
  return q<TaskRow>(`${TASK_SELECT} where ${where.join(" and ")} order by ${order}`, params);
}

export async function getTask(id: number): Promise<TaskRow | undefined> {
  return q1<TaskRow>(`${TASK_SELECT} where t.id = $1`, [id]);
}

export type Property = { id: number; name: string; town: string | null; archived: boolean; open_count: number };

export async function listProperties(includeArchived = false): Promise<Property[]> {
  return q<Property>(
    `select p.id, p.name, p.town, p.archived,
            (select count(*) from tasks t where t.property_id = p.id and not t.done) as open_count
       from properties p ${includeArchived ? "" : "where not p.archived"}
      order by p.archived, (substring(p.name from '^\\d+'))::numeric nulls last, lower(p.name)`,
  );
}

export type Comment = { id: number; user_id: number | null; user_name: string | null; user_color: string | null; body: string; created_at: Date };
export async function listComments(taskId: number): Promise<Comment[]> {
  return q<Comment>(
    `select c.id, c.user_id, u.name as user_name, u.color as user_color, c.body, c.created_at
       from comments c left join users u on u.id = c.user_id
      where c.task_id = $1 order by c.created_at`,
    [taskId],
  );
}

export type Attachment = { id: number; filename: string; mime: string; size: number; user_name: string | null; created_at: Date };
export async function listAttachments(taskId: number): Promise<Attachment[]> {
  return q<Attachment>(
    `select a.id, a.filename, a.mime, a.size, u.name as user_name, a.created_at
       from attachments a left join users u on u.id = a.user_id
      where a.task_id = $1 order by a.created_at`,
    [taskId],
  );
}

export type Reminder = { id: number; user_id: number; user_name: string; remind_at: Date; sent_at: Date | null };
export async function listReminders(taskId: number): Promise<Reminder[]> {
  return q<Reminder>(
    `select r.id, r.user_id, u.name as user_name, r.remind_at, r.sent_at
       from reminders r join users u on u.id = r.user_id
      where r.task_id = $1 order by r.remind_at`,
    [taskId],
  );
}

export type Notification = { id: number; kind: string; body: string; task_id: number | null; read_at: Date | null; created_at: Date; actor_name: string | null; actor_color: string | null };
export async function listNotifications(userId: number): Promise<Notification[]> {
  return q<Notification>(
    `select n.id, n.kind, n.body, n.task_id, n.read_at, n.created_at, u.name as actor_name, u.color as actor_color
       from notifications n left join users u on u.id = n.actor_id
      where n.user_id = $1 order by n.created_at desc limit 100`,
    [userId],
  );
}
export async function unreadCount(userId: number): Promise<number> {
  return (await q1<{ n: number }>(
    "select count(*) as n from notifications where user_id = $1 and read_at is null",
    [userId],
  ))!.n;
}

export type Recurring = {
  id: number; title: string; description: string; link_url: string | null;
  assignee_id: number | null; assignee_name: string | null; property_id: number | null;
  day_of_month: number; urgent: boolean; active: boolean;
};
export async function listRecurring(): Promise<Recurring[]> {
  return q<Recurring>(
    `select r.id, r.title, r.description, r.link_url, r.assignee_id, u.name as assignee_name,
            r.property_id, r.day_of_month, r.urgent, r.active
       from recurring r left join users u on u.id = r.assignee_id order by r.day_of_month, r.id`,
  );
}
