import { Pool, types, type QueryResultRow } from "pg";

// Return DATE columns as plain "YYYY-MM-DD" strings (no timezone shifting).
types.setTypeParser(1082, (v) => v);
// COUNT(*) etc. come back as bigint strings; our numbers are small.
types.setTypeParser(20, (v) => parseInt(v, 10));

const SCHEMA = `
create table if not exists users (
  id serial primary key,
  username text not null unique,
  name text not null,
  role text not null default 'member',
  password_hash text not null,
  color text not null default '#0f766e',
  active boolean not null default true,
  failed_logins int not null default 0,
  locked_until timestamptz,
  last_digest date,
  created_at timestamptz not null default now()
);
create table if not exists properties (
  id serial primary key,
  name text not null,
  town text,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists properties_name_key on properties (lower(name));
create table if not exists recurring (
  id serial primary key,
  title text not null,
  description text not null default '',
  link_url text,
  assignee_id int references users(id),
  property_id int references properties(id),
  day_of_month int not null,
  urgent boolean not null default false,
  active boolean not null default true,
  created_by int references users(id),
  created_at timestamptz not null default now()
);
create table if not exists tasks (
  id serial primary key,
  title text not null,
  description text not null default '',
  link_url text,
  assignee_id int references users(id),
  created_by int references users(id),
  property_id int references properties(id),
  due_date date,
  urgent boolean not null default false,
  done boolean not null default false,
  completed_at timestamptz,
  completed_by int references users(id),
  recurring_id int references recurring(id) on delete set null,
  period text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (recurring_id, period)
);
create index if not exists tasks_open_idx on tasks (done, due_date);
create table if not exists comments (
  id serial primary key,
  task_id int not null references tasks(id) on delete cascade,
  user_id int references users(id),
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists comments_task_idx on comments (task_id);
create table if not exists attachments (
  id serial primary key,
  task_id int not null references tasks(id) on delete cascade,
  user_id int references users(id),
  filename text not null,
  mime text not null,
  size int not null,
  data bytea not null,
  created_at timestamptz not null default now()
);
create index if not exists attachments_task_idx on attachments (task_id);
create table if not exists reminders (
  id serial primary key,
  task_id int not null references tasks(id) on delete cascade,
  user_id int not null references users(id),
  remind_at timestamptz not null,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists reminders_due_idx on reminders (remind_at) where sent_at is null;
create table if not exists notifications (
  id serial primary key,
  user_id int not null references users(id),
  actor_id int references users(id),
  task_id int references tasks(id) on delete cascade,
  kind text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on notifications (user_id, created_at desc);
create table if not exists push_subs (
  id serial primary key,
  user_id int not null references users(id),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
`;

type G = { pool?: Pool; ready?: Promise<void> };
const g = globalThis as unknown as { __rmr?: G };
const state: G = (g.__rmr ??= {});

export function dbUrl(): string {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return url;
}

function pool(): Pool {
  if (!state.pool) {
    // SSL is configured below, so drop ssl hints from the URL (they would override it).
    const url = new URL(dbUrl());
    const noSsl = url.searchParams.get("sslmode") === "disable";
    for (const k of ["sslmode", "sslrootcert", "supa", "pgbouncer"]) url.searchParams.delete(k);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    // Supabase serves a certificate from its own authority, which Node does not know.
    const selfSigned = /\.supabase\.(com|co)$/.test(url.hostname);
    state.pool = new Pool({
      connectionString: url.toString(),
      max: 5,
      ssl: local || noSsl ? undefined : { rejectUnauthorized: !selfSigned },
    });
  }
  return state.pool;
}

async function ensureSchema(): Promise<void> {
  const client = await pool().connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(770011)");
    await client.query(SCHEMA);
    await client.query("commit");
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export async function q<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (!state.ready) {
    state.ready = ensureSchema().catch((e) => {
      state.ready = undefined;
      throw e;
    });
  }
  await state.ready;
  const res = await pool().query<T>(text, params);
  return res.rows;
}

export async function q1<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T | undefined> {
  return (await q<T>(text, params))[0];
}
